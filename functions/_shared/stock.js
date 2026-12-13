/* A Floressência — stock automático em Cloudflare KV (binding STOCK_KV).
   Chave "stock": JSON { "<id>": quantidade }.
   Sem binding (ou sem chave), o stock é o do catálogo do servidor —
   comportamento anterior, sem baixa automática.
   Idempotência: cada evento Stripe processado fica em "event:<id>" e cada
   reserva (checkout concluído, pago ou MB WAY pendente) em
   "reservation:<session_id>", para a falha assíncrona repor só o que foi
   reservado e o sucesso assíncrono não baixar segunda vez. */
import { CATALOG, decodeItems } from "./order.js";

export const STOCK_KEY = "stock";

export function catalogStock() {
  return Object.fromEntries(CATALOG.map((p) => [p.id, p.stock]));
}

/* Normaliza um valor vindo do KV: só ids conhecidos, inteiros >= 0,
   ids em falta caem para o catálogo. */
export function normalizeStock(raw) {
  const stock = catalogStock();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return stock;
  for (const p of CATALOG) {
    const value = raw[p.id];
    if (Number.isInteger(value) && value >= 0) stock[p.id] = value;
  }
  return stock;
}

export async function getStock(kv) {
  if (!kv) return catalogStock();
  try {
    const raw = await kv.get(STOCK_KEY);
    if (!raw) return catalogStock();
    return normalizeStock(typeof raw === "string" ? JSON.parse(raw) : raw);
  } catch {
    return catalogStock();
  }
}

async function adjustStock(kv, items, sign) {
  const stock = await getStock(kv);
  for (const { product, qty } of items) {
    stock[product.id] = Math.max(0, (stock[product.id] ?? product.stock) + sign * qty);
  }
  await kv.put(STOCK_KEY, JSON.stringify(stock));
  return stock;
}

/**
 * Aplica o efeito de stock de um evento Checkout já classificado.
 * - checkout.session.completed: baixa (pago ou pendente = reserva)
 * - checkout.session.async_payment_failed: repõe, só se houve reserva
 * - checkout.session.async_payment_succeeded: nada (já baixou no completed)
 * Devolve { applied, duplicate?, stock? }. Sem KV: { applied: false }.
 * Erros de KV propagam: o handler responde 502 e a Stripe repete o evento;
 * a chave event:<id> impede baixar duas vezes nessa repetição.
 */
export async function applyStockEvent(kv, event) {
  if (!kv || !event?.id) return { applied: false };
  const session = event.data?.object;
  const items = decodeItems(session?.metadata?.cod_pecas || session?.metadata?.items);
  const eventKey = `event:${event.id}`;
  const reservationKey = session?.id ? `reservation:${session.id}` : null;

  if (await kv.get(eventKey)) return { applied: false, duplicate: true };

  let stock = null;
  if (event.type === "checkout.session.completed" && items.length) {
    stock = await adjustStock(kv, items, -1);
    if (reservationKey)
      await kv.put(reservationKey, JSON.stringify(items.map(({ product, qty }) => [product.id, qty])));
  } else if (event.type === "checkout.session.async_payment_failed" && items.length) {
    const reserved = reservationKey ? await kv.get(reservationKey) : null;
    if (reserved) {
      stock = await adjustStock(kv, items, +1);
      await kv.delete(reservationKey);
    }
  }
  // async_payment_succeeded: reserva mantém-se (pagamento confirmado).

  await kv.put(eventKey, event.type, { expirationTtl: 90 * 24 * 60 * 60 });
  return { applied: stock !== null, stock };
}
