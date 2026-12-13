/* A Floressência — verificação e interpretação do webhook da Stripe.
   Sem segredos neste ficheiro: o segredo vem de env.STRIPE_WEBHOOK_SECRET. */
import {
  ORDER_SOURCE,
  DELIVERY_OPTIONS,
  decodeItems,
  formatEUR,
} from "./order.js";

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmacSha256Hex(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(message)
  );
  return [...new Uint8Array(signature)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Verifica a assinatura Stripe-Signature (esquema v1) sobre o corpo RAW.
 * Rejeita timestamps fora da tolerância (proteção contra replay).
 */
export async function verifyStripeSignature(
  rawBody,
  signatureHeader,
  secret,
  { nowSeconds = Math.floor(Date.now() / 1000), toleranceSeconds = 300 } = {}
) {
  if (!rawBody || !signatureHeader || !secret) return false;
  let timestamp = null;
  const signatures = [];
  for (const part of String(signatureHeader).split(",")) {
    const [key, value] = part.split("=", 2).map((s) => s?.trim());
    if (key === "t") timestamp = Number(value);
    if (key === "v1" && value) signatures.push(value);
  }
  if (!Number.isFinite(timestamp) || signatures.length === 0) return false;
  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) return false;
  const expected = await hmacSha256Hex(secret, `${timestamp}.${rawBody}`);
  return signatures.some((sig) => timingSafeEqual(sig, expected));
}

/**
 * Decide o que fazer com um evento Checkout.
 * - paid:    dinheiro confirmado -> e-mail "pagamento confirmado" (preparar)
 * - pending: MB WAY/método assíncrono a aguardar -> e-mail de aviso, NÃO preparar
 * - failed:  pagamento assíncrono falhou -> e-mail de aviso, não preparar
 * - ignore:  outro evento / outra origem / nada a fazer
 * Nunca ouvir payment_intent.succeeded ao mesmo tempo: duplicaria a encomenda.
 */
export function classifyCheckoutEvent(event) {
  const session = event?.data?.object;
  if (!session || session.object !== "checkout.session") return "ignore";
  const md = session.metadata || {};
  if (md.Origem !== "afloressencia.com" && md.source !== ORDER_SOURCE)
    return "ignore";
  switch (event.type) {
    case "checkout.session.completed":
      return session.payment_status === "paid" ? "paid" : "pending";
    case "checkout.session.async_payment_succeeded":
      return "paid";
    case "checkout.session.async_payment_failed":
      return "failed";
    default:
      return "ignore";
  }
}

const SUBJECTS = {
  paid: "Pagamento confirmado — nova encomenda A Floressência",
  pending: "Encomenda a aguardar pagamento (MB WAY) — A Floressência",
  failed: "Pagamento falhou — encomenda A Floressência",
};

/* Total esperado: chave antiga total_cents ou nova Total "35,00 EUR". */
function parseTotalCents(metadata) {
  if (metadata.total_cents) return Number(metadata.total_cents) || null;
  const m = String(metadata.Total || "").match(/([\d.]+),(\d{2})/);
  return m ? Number(m[1].replace(/\./g, "")) * 100 + Number(m[2]) : null;
}

/** Monta o e-mail para o Jose (via Web3Forms, server-side). */
export function buildNotificationEmail({ event, action, accessKey }) {
  const session = event.data.object;
  const metadata = session.metadata || {};
  const items = decodeItems(metadata.cod_pecas || metadata.items);
  const orderId = metadata.Pedido || metadata.order_id || session.client_reference_id || session.id;
  const amountCents =
    typeof session.amount_total === "number"
      ? session.amount_total
      : parseTotalCents(metadata) || 0;
  const expectedCents = parseTotalCents(metadata);
  const customer = session.customer_details || {};
  const shipping = session.shipping_details || session.collected_information?.shipping_details;
  const deliveryCode =
    metadata.delivery ||
    Object.entries(DELIVERY_OPTIONS).find(([, label]) => label === metadata.Entrega)?.[0];
  const deliveryLabel =
    metadata.Entrega || DELIVERY_OPTIONS[metadata.delivery] || metadata.delivery || "—";
  const metaName = metadata.Cliente || metadata.customer_name;
  const metaPhone = metadata.Telefone || metadata.customer_phone;
  const metaMessage = metadata.Mensagem || metadata.customer_message;

  const lines = [];
  if (action === "paid")
    lines.push("Pagamento confirmado na Stripe. Pode preparar a encomenda.", "");
  else if (action === "pending")
    lines.push(
      "O cliente concluiu o checkout mas o pagamento (ex.: MB WAY) ainda está a aguardar confirmação.",
      "NÃO prepare ainda: vai receber outro e-mail quando o pagamento confirmar ou falhar.",
      ""
    );
  else
    lines.push("O pagamento assíncrono falhou. NÃO prepare esta encomenda.", "");

  lines.push(`Encomenda: ${orderId}`, "");
  if (items.length) {
    for (const { product, qty, lineTotalCents } of items)
      lines.push(
        `• ${product.name} (${product.size}) — ${qty} × ${formatEUR(product.priceCents)} = ${formatEUR(lineTotalCents)}`
      );
  } else {
    lines.push("• (peças não descodificadas — ver sessão na Stripe)");
  }
  lines.push("", `Total pago/esperado: ${formatEUR(amountCents)}`);
  if (expectedCents !== null && expectedCents !== amountCents)
    lines.push(
      `ATENÇÃO: total da sessão (${formatEUR(amountCents)}) difere do total da encomenda (${formatEUR(expectedCents)}). Verifique na Stripe antes de preparar.`
    );
  if (deliveryCode === "envio")
    lines.push("Portes: a combinar com o cliente (não incluídos no pagamento).");

  lines.push(
    "",
    `Nome: ${customer.name || metaName || "—"}`,
    `E-mail: ${customer.email || session.customer_email || "—"}`,
    `Telefone: ${customer.phone || metaPhone || "—"}`,
    `Entrega: ${deliveryLabel}`
  );
  if (shipping?.address) {
    const a = shipping.address;
    lines.push(
      `Morada de envio: ${[shipping.name, a.line1, a.line2, a.postal_code, a.city, a.country]
        .filter(Boolean)
        .join(", ")}`
    );
  }
  if (metaMessage) lines.push(`Mensagem do cliente: ${metaMessage}`);
  lines.push(
    "",
    `Sessão Stripe: ${session.id}`,
    `Evento Stripe: ${event.id} (${event.type})`,
    "Se receber este mesmo evento outra vez, é uma repetição do webhook — a encomenda é a mesma."
  );

  return {
    access_key: accessKey,
    subject: `${SUBJECTS[action]} · ${orderId}`,
    from_name: "Site A Floressência (Stripe)",
    name: customer.name || metaName || "Cliente A Floressência",
    email: customer.email || session.customer_email || "",
    replyto: customer.email || session.customer_email || "",
    message: lines.join("\n"),
  };
}
