/* POST /api/stripe-webhook — recebe eventos da Stripe Checkout.
   Cloudflare Pages Function. Verifica a assinatura com
   env.STRIPE_WEBHOOK_SECRET (secret na Cloudflare) e avisa o Jose por
   e-mail via Web3Forms (env.WEB3FORMS_ACCESS_KEY).
   Eventos a configurar no Dashboard da Stripe:
     checkout.session.completed
     checkout.session.async_payment_succeeded
     checkout.session.async_payment_failed
   Idempotência: se existir um binding KV chamado ORDER_EVENTS, cada evento
   só gera um e-mail. Sem KV, repetições do webhook podem repetir o e-mail
   (o id do evento vai no corpo para o Jose reconhecer a repetição). */
import {
  verifyStripeSignature,
  classifyCheckoutEvent,
  buildNotificationEmail,
} from "../_shared/webhook.js";
import { applyStockEvent } from "../_shared/stock.js";

const WEB3FORMS_URL = "https://api.web3forms.com/submit";
const MAX_BODY_BYTES = 256 * 1024;

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export function createWebhookHandler({ fetchImpl = fetch } = {}) {
  return async function onRequestPost({ request, env }) {
    if (!env.STRIPE_WEBHOOK_SECRET)
      return json(503, { error: "webhook_not_configured" });

    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES)
      return json(413, { error: "body_too_large" });

    const valid = await verifyStripeSignature(
      rawBody,
      request.headers.get("Stripe-Signature"),
      env.STRIPE_WEBHOOK_SECRET
    );
    if (!valid) return json(400, { error: "invalid_signature" });

    let event;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return json(400, { error: "invalid_json" });
    }

    const action = classifyCheckoutEvent(event);
    if (action === "ignore") return json(200, { received: true, ignored: true });

    if (!env.WEB3FORMS_ACCESS_KEY)
      // 500 faz a Stripe repetir mais tarde, quando a configuração estiver certa.
      return json(500, { error: "notification_not_configured" });

    const kv = env.ORDER_EVENTS;
    if (kv && event.id) {
      const seen = await kv.get(event.id).catch(() => null);
      if (seen) return json(200, { received: true, duplicate: true });
    }

    // Baixa/reposição automática de stock (binding STOCK_KV), antes do
    // e-mail: se o e-mail falhar e a Stripe repetir, event:<id> no KV
    // impede baixar duas vezes. Sem binding, comportamento anterior.
    if (env.STOCK_KV) {
      try {
        await applyStockEvent(env.STOCK_KV, event);
      } catch {
        console.error("STOCK_KV update failed for", event.id);
        return json(502, { error: "stock_update_failed" }); // Stripe repete
      }
    }

    const payload = buildNotificationEmail({
      event,
      action,
      accessKey: env.WEB3FORMS_ACCESS_KEY,
    });

    let response;
    try {
      response = await fetchImpl(WEB3FORMS_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      return json(502, { error: "notification_failed" }); // Stripe repete
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.success !== true)
      return json(502, { error: "notification_failed" }); // Stripe repete

    if (kv && event.id) {
      // Guardar 90 dias; se isto falhar, o e-mail já foi — não pedir repetição.
      await kv
        .put(event.id, action, { expirationTtl: 90 * 24 * 60 * 60 })
        .catch(() => console.error("ORDER_EVENTS put failed for", event.id));
    }
    return json(200, { received: true, action });
  };
}

export const onRequestPost = createWebhookHandler();
