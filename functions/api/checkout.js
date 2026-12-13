/* POST /api/checkout — cria uma Stripe Checkout Session (hospedada).
   Cloudflare Pages Function. DESLIGADO por omissão:
   só funciona com env.STRIPE_CHECKOUT_ENABLED === "true" e
   env.STRIPE_SECRET_KEY definido como secret na Cloudflare.
   O browser envia apenas ids/quantidades e dados do cliente;
   preços e stock são validados no servidor (functions/_shared/order.js). */
import { validateOrderInput, buildCheckoutForm, OrderError } from "../_shared/order.js";
import { getStock } from "../_shared/stock.js";

const STRIPE_CHECKOUT_URL = "https://api.stripe.com/v1/checkout/sessions";
const MAX_BODY_BYTES = 16 * 1024;

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function allowedOrigins(env, siteOrigin) {
  const extra = String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return new Set([siteOrigin, "https://www.afloressencia.com", ...extra]);
}

export function createCheckoutHandler({ fetchImpl = fetch } = {}) {
  return async function onRequestPost({ request, env }) {
    if (env.STRIPE_CHECKOUT_ENABLED !== "true" || !env.STRIPE_SECRET_KEY)
      return json(503, {
        error: "checkout_disabled",
        message: "O pagamento online ainda não está disponível. Envie a encomenda pelo formulário.",
      });

    const siteOrigin = String(env.SITE_ORIGIN || "https://afloressencia.com").replace(/\/$/, "");
    const origin = request.headers.get("Origin");
    if (origin && !allowedOrigins(env, siteOrigin).has(origin))
      return json(403, { error: "forbidden_origin", message: "Origem não permitida." });

    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (contentLength > MAX_BODY_BYTES)
      return json(413, { error: "body_too_large", message: "Pedido demasiado grande." });

    let input;
    try {
      input = await request.json();
    } catch {
      return json(400, { error: "invalid_json", message: "Pedido inválido." });
    }

    let order;
    try {
      // Stock real do KV quando o binding existe; sem KV, catálogo.
      const stock = env.STOCK_KV ? await getStock(env.STOCK_KV) : null;
      order = validateOrderInput(input, stock);
    } catch (error) {
      if (error instanceof OrderError)
        return json(error.status, { error: error.code, message: error.message });
      throw error;
    }

    const orderId =
      `AF-${Date.now().toString(36).toUpperCase()}-` +
      crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
    const form = buildCheckoutForm({
      order,
      siteOrigin,
      orderId,
      nowSeconds: Math.floor(Date.now() / 1000),
    });

    let stripeResponse;
    try {
      stripeResponse = await fetchImpl(STRIPE_CHECKOUT_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
          "Content-Type": "application/x-www-form-urlencoded",
          "Idempotency-Key": orderId,
        },
        body: form.toString(),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      return json(502, {
        error: "stripe_unreachable",
        message: "Não foi possível iniciar o pagamento agora. Tente outra vez.",
      });
    }

    const session = await stripeResponse.json().catch(() => ({}));
    if (!stripeResponse.ok || !session.url) {
      // Registar só o código de erro da Stripe — nunca chaves nem dados do cliente.
      console.error("Stripe checkout session failed:", session?.error?.code || stripeResponse.status);
      return json(502, {
        error: "stripe_error",
        message: "Não foi possível iniciar o pagamento agora. Tente outra vez.",
      });
    }
    if (!String(session.url).startsWith("https://checkout.stripe.com/"))
      return json(502, {
        error: "stripe_error",
        message: "Não foi possível iniciar o pagamento agora. Tente outra vez.",
      });

    return json(200, { url: session.url, orderId, totalCents: order.totalCents });
  };
}

export const onRequestPost = createCheckoutHandler();
