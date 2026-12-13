/* Testes da baixa automática de stock (KV mock, sem rede/chaves reais).
   Correr: node --test "functions/_tests/*.test.mjs" */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

import { catalogStock, getStock, applyStockEvent } from "../_shared/stock.js";
import { createStockHandler } from "../api/stock.js";
import { createCheckoutHandler } from "../api/checkout.js";
import { createWebhookHandler } from "../api/stripe-webhook.js";

function mockKv(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    get: async (k) => store.get(k) ?? null,
    put: async (k, v) => store.set(k, v),
    delete: async (k) => store.delete(k),
  };
}

const customer = {
  name: "Cliente Teste",
  email: "cliente@exemplo.pt",
  phone: "",
  delivery: "Levantamento no Porto",
  message: "",
};

/* items "0:1,12:2" = Bandeja Terra Nova ×1 (stock 1), Tigela Lisa ×2 (stock 2) */
function event(id, type, paymentStatus = "paid", sessionId = "cs_stock_1") {
  return {
    id,
    type,
    data: {
      object: {
        id: sessionId,
        object: "checkout.session",
        payment_status: paymentStatus,
        amount_total: 6500,
        customer_email: customer.email,
        customer_details: { name: customer.name, email: customer.email },
        client_reference_id: "AF-STOCK",
        metadata: {
          source: "afloressencia-site",
          order_id: "AF-STOCK",
          items: "0:1,12:2",
          total_cents: "6500",
          delivery: "levantamento",
          customer_name: customer.name,
          customer_phone: "",
          customer_message: "",
        },
      },
    },
  };
}

test("sem KV: getStock devolve catálogo e applyStockEvent não faz nada", async () => {
  assert.deepEqual(await getStock(null), catalogStock());
  assert.deepEqual(await getStock(undefined), catalogStock());
  const res = await applyStockEvent(null, event("evt_1", "checkout.session.completed"));
  assert.equal(res.applied, false);
});

test("GET /api/stock: fallback catálogo sem KV, valores do KV com binding", async () => {
  const handler = createStockHandler();
  const fallback = await (await handler({ env: {} })).json();
  assert.equal(fallback.stock["bandeja-terra-nova"], 1);
  assert.equal(fallback.stock["tigela-lisa"], 2);

  const kv = mockKv({ stock: JSON.stringify({ "tigela-lisa": 0, "desconhecida": 9 }) });
  const fromKv = await (await handler({ env: { STOCK_KV: kv } })).json();
  assert.equal(fromKv.stock["tigela-lisa"], 0);
  assert.equal(fromKv.stock["carrossel"], 2); // em falta -> catálogo
  assert.equal(fromKv.stock["desconhecida"], undefined);
});

test("completed (pago) baixa stock e nunca abaixo de 0", async () => {
  const kv = mockKv();
  const res = await applyStockEvent(kv, event("evt_pago", "checkout.session.completed", "paid"));
  assert.equal(res.applied, true);
  const stock = await getStock(kv);
  assert.equal(stock["bandeja-terra-nova"], 0);
  assert.equal(stock["tigela-lisa"], 0);

  // Outra encomenda igual (outra sessão/evento): continua 0, não negativo.
  await applyStockEvent(kv, event("evt_pago_2", "checkout.session.completed", "paid", "cs_stock_2"));
  const stock2 = await getStock(kv);
  assert.equal(stock2["bandeja-terra-nova"], 0);
  assert.equal(stock2["tigela-lisa"], 0);
});

test("completed pendente (MB WAY) reserva; failed repõe; succeeded não baixa de novo", async () => {
  const kv = mockKv();
  await applyStockEvent(kv, event("evt_pend", "checkout.session.completed", "unpaid"));
  assert.equal((await getStock(kv))["tigela-lisa"], 0);

  await applyStockEvent(kv, event("evt_ok", "checkout.session.async_payment_succeeded", "paid"));
  assert.equal((await getStock(kv))["tigela-lisa"], 0); // sem segunda baixa

  const kv2 = mockKv();
  await applyStockEvent(kv2, event("evt_pend2", "checkout.session.completed", "unpaid"));
  await applyStockEvent(kv2, event("evt_fail", "checkout.session.async_payment_failed", "unpaid"));
  const restored = await getStock(kv2);
  assert.equal(restored["bandeja-terra-nova"], 1);
  assert.equal(restored["tigela-lisa"], 2);

  // Falha sem reserva prévia não inventa stock.
  const kv3 = mockKv();
  await applyStockEvent(kv3, event("evt_fail_orfao", "checkout.session.async_payment_failed", "unpaid"));
  assert.deepEqual(await getStock(kv3), catalogStock());
});

test("idempotência: mesmo event id repetido não baixa duas vezes", async () => {
  const kv = mockKv();
  const ev = event("evt_dup", "checkout.session.completed", "paid");
  await applyStockEvent(kv, ev);
  const again = await applyStockEvent(kv, ev);
  assert.equal(again.duplicate, true);
  const stock = await getStock(kv);
  assert.equal(stock["bandeja-terra-nova"], 0);
  assert.equal(stock["tigela-lisa"], 0);
  assert.ok(kv.store.has("event:evt_dup"));
});

test("checkout valida contra stock do KV (esgotado -> 409, sem chamar Stripe)", async () => {
  let calls = 0;
  const handler = createCheckoutHandler({
    fetchImpl: async () => {
      calls++;
      return Response.json({ url: "https://checkout.stripe.com/c/pay/cs_x" });
    },
  });
  const request = new Request("https://afloressencia.com/api/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://afloressencia.com" },
    body: JSON.stringify({ ...customer, items: [{ id: "tigela-lisa", qty: 1 }] }),
  });
  const res = await handler({
    request,
    env: {
      STRIPE_CHECKOUT_ENABLED: "true",
      STRIPE_SECRET_KEY: "sk_test_FALSO",
      STOCK_KV: mockKv({ stock: JSON.stringify({ "tigela-lisa": 0 }) }),
    },
  });
  assert.equal(res.status, 409);
  assert.equal(calls, 0);
});

/* Webhook completo com STOCK_KV (assinatura real HMAC, segredo falso). */
const WEBHOOK_SECRET = "whsec_FALSO_STOCK";
function signed(eventObj) {
  const raw = JSON.stringify(eventObj);
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", WEBHOOK_SECRET).update(`${t}.${raw}`).digest("hex");
  return new Request("https://afloressencia.com/api/stripe-webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Stripe-Signature": `t=${t},v1=${sig}` },
    body: raw,
  });
}

test("webhook com STOCK_KV baixa uma vez mesmo com repetição do evento", async () => {
  const kv = mockKv();
  let emails = 0;
  const handler = createWebhookHandler({
    fetchImpl: async () => {
      emails++;
      return Response.json({ success: true });
    },
  });
  const env = {
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    WEB3FORMS_ACCESS_KEY: "chave-teste",
    STOCK_KV: kv,
  };
  const ev = event("evt_hook", "checkout.session.completed", "paid");
  assert.equal((await handler({ request: signed(ev), env })).status, 200);
  assert.equal((await handler({ request: signed(ev), env })).status, 200);
  const stock = await getStock(kv);
  assert.equal(stock["bandeja-terra-nova"], 0);
  assert.equal(stock["tigela-lisa"], 0);
  assert.ok(emails >= 1); // e-mail pode repetir sem ORDER_EVENTS; stock não
});

test("webhook sem STOCK_KV mantém comportamento anterior (só e-mail)", async () => {
  let emails = 0;
  const handler = createWebhookHandler({
    fetchImpl: async () => {
      emails++;
      return Response.json({ success: true });
    },
  });
  const res = await handler({
    request: signed(event("evt_sem_kv", "checkout.session.completed", "paid")),
    env: { STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET, WEB3FORMS_ACCESS_KEY: "chave-teste" },
  });
  assert.equal(res.status, 200);
  assert.equal(emails, 1);
});
