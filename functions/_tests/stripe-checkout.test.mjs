/* Testes locais da integração Stripe — sem rede e sem chaves reais.
   Correr: node --test "functions/_tests/*.test.mjs"
   (pasta com "_" = não é rota nem é servida como ficheiro estático) */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";

import {
  CATALOG,
  validateOrderInput,
  buildCheckoutForm,
  encodeItems,
  decodeItems,
} from "../_shared/order.js";
import {
  verifyStripeSignature,
  classifyCheckoutEvent,
  buildNotificationEmail,
} from "../_shared/webhook.js";
import { createCheckoutHandler } from "../api/checkout.js";
import { createWebhookHandler } from "../api/stripe-webhook.js";

const customer = {
  name: "Cliente Teste",
  email: "cliente@exemplo.pt",
  phone: "+351 900 000 000",
  delivery: "Levantamento no Porto",
  message: "",
};

test("catálogo do servidor coincide com app.js (ids, preços, stock)", () => {
  const appJs = readFileSync(new URL("../../app.js", import.meta.url), "utf8");
  const found = [...appJs.matchAll(/id:"([^"]+)"[^}]*?price:([\d.]+), stock:(\d+)/g)]
    .map((m) => ({ id: m[1], priceCents: Math.round(Number(m[2]) * 100), stock: Number(m[3]) }));
  assert.equal(found.length, 13);
  assert.deepEqual(
    CATALOG.map(({ id, priceCents, stock }) => ({ id, priceCents, stock })),
    found
  );
});

test("validação recalcula total no servidor e ignora preço do cliente", () => {
  const order = validateOrderInput({
    ...customer,
    items: [
      { id: "bandeja-terra-nova", qty: 1, price: 0.01 },
      { id: "tigela-lisa", qty: 2, priceCents: 1 },
    ],
  });
  assert.equal(order.totalCents, 3500 + 2 * 1500);
});

test("validação rejeita stock a mais, ids repetidos somados e peça desconhecida", () => {
  assert.throws(
    () => validateOrderInput({ ...customer, items: [{ id: "bandeja-terra-nova", qty: 2 }] }),
    /Só temos 1/
  );
  assert.throws(
    () =>
      validateOrderInput({
        ...customer,
        items: [
          { id: "bandeja-terra-nova", qty: 1 },
          { id: "bandeja-terra-nova", qty: 1 },
        ],
      }),
    /Só temos 1/
  );
  assert.throws(
    () => validateOrderInput({ ...customer, items: [{ id: "nao-existe", qty: 1 }] }),
    /já não está disponível/
  );
  assert.throws(
    () => validateOrderInput({ ...customer, email: "sem-arroba", items: [{ id: "carrossel", qty: 1 }] }),
    /e-mail válido/
  );
});

test("encode/decode de peças para metadata faz round-trip", () => {
  const order = validateOrderInput({
    ...customer,
    items: [
      { id: "carrossel", qty: 2 },
      { id: "tigela-lisa", qty: 1 },
    ],
  });
  const decoded = decodeItems(encodeItems(order.items));
  assert.deepEqual(
    decoded.map((d) => [d.product.id, d.qty]),
    [
      ["carrossel", 2],
      ["tigela-lisa", 1],
    ]
  );
});

test("parâmetros Checkout: EUR, locale pt, métodos dinâmicos, URLs certas", () => {
  const order = validateOrderInput({
    ...customer,
    delivery: "Envio por correio / transportadora",
    items: [{ id: "vaso-canelado", qty: 1 }],
  });
  const form = buildCheckoutForm({
    order,
    siteOrigin: "https://afloressencia.com",
    orderId: "AF-TESTE",
    nowSeconds: 1_700_000_000,
  });
  assert.equal(form.get("mode"), "payment");
  assert.equal(form.get("locale"), "pt");
  assert.equal(form.get("customer_email"), customer.email);
  assert.equal(form.get("line_items[0][price_data][currency]"), "eur");
  assert.equal(form.get("line_items[0][price_data][unit_amount]"), "2500");
  assert.equal(form.get("payment_method_types[0]"), null); // dinâmicos do Dashboard
  assert.match(form.get("success_url"), /^https:\/\/afloressencia\.com\/\?pagamento=sucesso/);
  assert.equal(form.get("cancel_url"), "https://afloressencia.com/?pagamento=cancelado");
  assert.equal(form.get("shipping_address_collection[allowed_countries][0]"), "PT");
  // Metadata legível em português (a Stripe mostra-a no e-mail/Dashboard)
  assert.equal(form.get("metadata[Origem]"), "afloressencia.com");
  assert.equal(form.get("metadata[Pedido]"), "AF-TESTE");
  assert.equal(form.get("metadata[Cliente]"), customer.name);
  assert.equal(form.get("metadata[Entrega]"), "Envio por correio / transportadora");
  assert.equal(form.get("metadata[Pecas]"), "Vaso Canelado × 1");
  assert.equal(form.get("metadata[Total]"), "25,00 EUR");
  assert.ok(form.get("metadata[cod_pecas]").length <= 500);
  assert.equal(form.get("metadata[customer_name]"), null);
  assert.equal(form.get("metadata[items]"), null);
  assert.equal(form.get("payment_intent_data[metadata][Pecas]"), "Vaso Canelado × 1");
});

function checkoutRequest(body, origin = "https://afloressencia.com") {
  return new Request("https://afloressencia.com/api/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify(body),
  });
}

test("checkout desligado por omissão: 503 e nenhuma chamada à Stripe", async () => {
  let calls = 0;
  const handler = createCheckoutHandler({
    fetchImpl: async () => {
      calls++;
      throw new Error("não devia chamar");
    },
  });
  const res = await handler({
    request: checkoutRequest({ ...customer, items: [{ id: "carrossel", qty: 1 }] }),
    env: {},
  });
  assert.equal(res.status, 503);
  assert.equal(calls, 0);
});

test("checkout ligado (mock): cria sessão com preços do servidor, sem vazar segredo", async () => {
  let captured;
  const handler = createCheckoutHandler({
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return Response.json({ url: "https://checkout.stripe.com/c/pay/cs_teste" });
    },
  });
  const res = await handler({
    request: checkoutRequest({
      ...customer,
      items: [{ id: "bandeja-organica-folha-dourada", qty: 1, price: 1 }],
    }),
    env: {
      STRIPE_CHECKOUT_ENABLED: "true",
      STRIPE_SECRET_KEY: "sk_test_FALSO",
      SITE_ORIGIN: "https://afloressencia.com",
    },
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.totalCents, 4000);
  assert.ok(!JSON.stringify(body).includes("sk_test_FALSO"));
  assert.equal(captured.url, "https://api.stripe.com/v1/checkout/sessions");
  assert.equal(captured.options.headers.Authorization, "Bearer sk_test_FALSO");
  const sent = new URLSearchParams(captured.options.body);
  assert.equal(sent.get("line_items[0][price_data][unit_amount]"), "4000");
});

test("checkout rejeita origem estranha", async () => {
  const handler = createCheckoutHandler({ fetchImpl: async () => Response.json({}) });
  const res = await handler({
    request: checkoutRequest(
      { ...customer, items: [{ id: "carrossel", qty: 1 }] },
      "https://site-mau.exemplo"
    ),
    env: { STRIPE_CHECKOUT_ENABLED: "true", STRIPE_SECRET_KEY: "sk_test_FALSO" },
  });
  assert.equal(res.status, 403);
});

/* ---------- Webhook ---------- */

const WEBHOOK_SECRET = "whsec_FALSO_DE_TESTE";

function signedRequest(event, { secret = WEBHOOK_SECRET, timestamp = Math.floor(Date.now() / 1000) } = {}) {
  const raw = JSON.stringify(event);
  const signature = createHmac("sha256", secret)
    .update(`${timestamp}.${raw}`)
    .digest("hex");
  return new Request("https://afloressencia.com/api/stripe-webhook", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Stripe-Signature": `t=${timestamp},v1=${signature}`,
    },
    body: raw,
  });
}

function checkoutEvent(type, paymentStatus, overrides = {}) {
  return {
    id: "evt_teste_1",
    type,
    data: {
      object: {
        id: "cs_teste_1",
        object: "checkout.session",
        payment_status: paymentStatus,
        amount_total: 4000,
        currency: "eur",
        customer_email: customer.email,
        customer_details: { name: customer.name, email: customer.email, phone: customer.phone },
        client_reference_id: "AF-TESTE",
        metadata: {
          source: "afloressencia-site",
          order_id: "AF-TESTE",
          items: "4:1", // Bandeja Orgânica Folha Dourada ×1
          total_cents: "4000",
          delivery: "levantamento",
          customer_name: customer.name,
          customer_phone: customer.phone,
          customer_message: "",
        },
        ...overrides,
      },
    },
  };
}

test("assinatura webhook: válida passa, adulterada e antiga falham", async () => {
  const event = checkoutEvent("checkout.session.completed", "paid");
  const raw = JSON.stringify(event);
  const now = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", WEBHOOK_SECRET).update(`${now}.${raw}`).digest("hex");
  assert.equal(await verifyStripeSignature(raw, `t=${now},v1=${sig}`, WEBHOOK_SECRET), true);
  assert.equal(await verifyStripeSignature(raw + " ", `t=${now},v1=${sig}`, WEBHOOK_SECRET), false);
  const old = now - 3600;
  const oldSig = createHmac("sha256", WEBHOOK_SECRET).update(`${old}.${raw}`).digest("hex");
  assert.equal(await verifyStripeSignature(raw, `t=${old},v1=${oldSig}`, WEBHOOK_SECRET), false);
});

test("classificação: cartão pago, MB WAY pendente, sucesso/falha assíncronos", () => {
  assert.equal(classifyCheckoutEvent(checkoutEvent("checkout.session.completed", "paid")), "paid");
  assert.equal(classifyCheckoutEvent(checkoutEvent("checkout.session.completed", "unpaid")), "pending");
  assert.equal(classifyCheckoutEvent(checkoutEvent("checkout.session.async_payment_succeeded", "paid")), "paid");
  assert.equal(classifyCheckoutEvent(checkoutEvent("checkout.session.async_payment_failed", "unpaid")), "failed");
  assert.equal(
    classifyCheckoutEvent(checkoutEvent("checkout.session.completed", "paid", { metadata: { source: "outro" } })),
    "ignore"
  );
});

test("webhook pago envia um e-mail de encomenda via Web3Forms (mock)", async () => {
  const sent = [];
  const handler = createWebhookHandler({
    fetchImpl: async (url, options) => {
      sent.push({ url, payload: JSON.parse(options.body) });
      return Response.json({ success: true });
    },
  });
  const res = await handler({
    request: signedRequest(checkoutEvent("checkout.session.completed", "paid")),
    env: { STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET, WEB3FORMS_ACCESS_KEY: "chave-teste" },
  });
  assert.equal(res.status, 200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, "https://api.web3forms.com/submit");
  assert.match(sent[0].payload.subject, /Pagamento confirmado/);
  assert.match(sent[0].payload.message, /Bandeja Orgânica Folha Dourada/);
  assert.match(sent[0].payload.message, /AF-TESTE/);
});

test("webhook com assinatura inválida: 400 e nenhum e-mail", async () => {
  let calls = 0;
  const handler = createWebhookHandler({
    fetchImpl: async () => {
      calls++;
      return Response.json({ success: true });
    },
  });
  const res = await handler({
    request: signedRequest(checkoutEvent("checkout.session.completed", "paid"), { secret: "whsec_ERRADO" }),
    env: { STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET, WEB3FORMS_ACCESS_KEY: "chave-teste" },
  });
  assert.equal(res.status, 400);
  assert.equal(calls, 0);
});

test("webhook repetido com KV ORDER_EVENTS não duplica o e-mail", async () => {
  const store = new Map();
  const kv = {
    get: async (k) => store.get(k) ?? null,
    put: async (k, v) => store.set(k, v),
  };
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
    ORDER_EVENTS: kv,
  };
  const event = checkoutEvent("checkout.session.completed", "paid");
  const first = await handler({ request: signedRequest(event), env });
  const second = await handler({ request: signedRequest(event), env });
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(emails, 1);
});

test("falha a enviar e-mail devolve erro para a Stripe repetir", async () => {
  const handler = createWebhookHandler({
    fetchImpl: async () => Response.json({ success: false }, { status: 500 }),
  });
  const res = await handler({
    request: signedRequest(checkoutEvent("checkout.session.completed", "paid")),
    env: { STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET, WEB3FORMS_ACCESS_KEY: "chave-teste" },
  });
  assert.equal(res.status, 502);
});

test("webhook lê metadata nova legível (Pedido/Pecas/Total/cod_pecas)", () => {
  const event = checkoutEvent("checkout.session.completed", "paid", {
    amount_total: 3500,
    metadata: {
      Origem: "afloressencia.com",
      Pedido: "AF-NOVO",
      Cliente: customer.name,
      Telefone: customer.phone,
      Entrega: "Envio por correio / transportadora",
      Pecas: "Bandeja Terra Nova × 1",
      Total: "35,00 EUR",
      Mensagem: "Para oferta",
      cod_pecas: "0:1",
    },
  });
  assert.equal(classifyCheckoutEvent(event), "paid");
  const email = buildNotificationEmail({ event, action: "paid", accessKey: "x" });
  assert.match(email.subject, /AF-NOVO/);
  assert.match(email.message, /Bandeja Terra Nova/);
  assert.match(email.message, /Portes: a combinar/);
  assert.match(email.message, /Mensagem do cliente: Para oferta/);
  assert.doesNotMatch(email.message, /ATENÇÃO/);
});
