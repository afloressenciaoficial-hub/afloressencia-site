/* A Floressência — lógica server-side partilhada (Cloudflare Pages Functions).
   Ficheiros em functions/_shared/ não são rotas: são importados pelas
   Functions em functions/api/. Nunca colocar segredos aqui.

   IMPORTANTE — catálogo duplicado de propósito:
   os preços/stock abaixo são a fonte de verdade do servidor. O browser só
   envia ids e quantidades; qualquer preço enviado pelo cliente é ignorado.
   Ao mudar preços/stock, atualizar app.js E este ficheiro (o teste em
   functions/_tests/ compara os dois e falha se divergirem). */

export const ORDER_SOURCE = "afloressencia-site";

export const CATALOG = [
  { id: "bandeja-terra-nova", name: "Bandeja Terra Nova", size: "18 × 9,6 cm", priceCents: 3500, stock: 1 },
  { id: "bandeja-oval-terra-nova", name: "Bandeja Oval Terra Nova", size: "10 × 18 cm", priceCents: 3000, stock: 2 },
  { id: "vaso-canelado", name: "Vaso Canelado", size: "18 × 8 × 4,5 cm", priceCents: 2500, stock: 2 },
  { id: "tigela-concha", name: "Tigela Concha", size: "5 × 15 cm", priceCents: 3000, stock: 2 },
  { id: "bandeja-organica-folha-dourada", name: "Bandeja Orgânica Folha Dourada", size: "29 × 18 × 2 cm", priceCents: 4000, stock: 2 },
  { id: "carrossel", name: "Carrossel", size: "10 × 4 × 11 cm", priceCents: 2500, stock: 2 },
  { id: "prato-ondulado", name: "Prato Ondulado", size: "4 × 13 cm", priceCents: 2000, stock: 2 },
  { id: "vaso-borda-ondulada", name: "Vaso de Borda Ondulada", size: "5,6 × 8,4 cm", priceCents: 1500, stock: 1 },
  { id: "potiche-canelado-bandeja", name: "Potiche Canelado com Bandeja", size: "Potiche 18 × 4 cm · Bandeja 4 × 8,2 cm", priceCents: 2500, stock: 2 },
  { id: "tigela-canelada", name: "Tigela Canelada", size: "5,5 × 14,2 cm", priceCents: 2500, stock: 2 },
  { id: "prato-marmorizado", name: "Prato Marmorizado", size: "20,8 × 21,3 cm", priceCents: 3500, stock: 1 },
  { id: "porta-objetos-nichos", name: "Porta-objetos de Nichos", size: "10 × 14,5 cm", priceCents: 1500, stock: 2 },
  { id: "tigela-lisa", name: "Tigela Lisa", size: "13 × 4 cm", priceCents: 1500, stock: 2 },
];

const byId = new Map(CATALOG.map((p) => [p.id, p]));

/* Opções de entrega: código curto (metadata) <-> texto do formulário atual. */
export const DELIVERY_OPTIONS = {
  levantamento: "Levantamento no Porto",
  envio: "Envio por correio / transportadora",
  combinar: "A combinar",
};

export class OrderError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (v, max) => String(v ?? "").trim().slice(0, max);

function normalizeDelivery(value) {
  const v = clean(value, 80);
  if (DELIVERY_OPTIONS[v]) return v;
  const found = Object.entries(DELIVERY_OPTIONS).find(([, label]) => label === v);
  return found ? found[0] : null;
}

/**
 * Valida o pedido do browser e recalcula tudo no servidor.
 * Entrada esperada: { items: [{id, qty}], name, email, phone, delivery, message }
 * Preços vindos do cliente são deliberadamente ignorados.
 */
export function validateOrderInput(input, stockMap = null) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new OrderError(400, "invalid_body", "Pedido inválido.");

  const name = clean(input.name, 120);
  const email = clean(input.email, 254).toLowerCase();
  const phone = clean(input.phone, 40);
  const message = clean(input.message, 1000);
  const delivery = normalizeDelivery(input.delivery);

  if (!name) throw new OrderError(400, "missing_name", "Indique o seu nome.");
  if (!EMAIL_RE.test(email))
    throw new OrderError(400, "invalid_email", "Indique um e-mail válido.");
  if (phone && !/^[+()\-.\s\d]{6,40}$/.test(phone))
    throw new OrderError(400, "invalid_phone", "Telefone inválido.");
  if (!delivery)
    throw new OrderError(400, "invalid_delivery", "Escolha uma forma de entrega.");

  if (!Array.isArray(input.items) || input.items.length === 0)
    throw new OrderError(400, "empty_cart", "A sua seleção está vazia.");
  if (input.items.length > CATALOG.length)
    throw new OrderError(400, "too_many_items", "Seleção demasiado grande.");

  // Juntar ids repetidos antes de validar stock (evita contornar o limite).
  const quantities = new Map();
  for (const raw of input.items) {
    const id = clean(raw?.id, 80);
    const qty = raw?.qty;
    if (!byId.has(id))
      throw new OrderError(400, "unknown_product", "Uma das peças já não está disponível.");
    if (!Number.isInteger(qty) || qty < 1)
      throw new OrderError(400, "invalid_quantity", "Quantidade inválida.");
    quantities.set(id, (quantities.get(id) || 0) + qty);
  }

  const items = [];
  let totalCents = 0;
  for (const [id, qty] of quantities) {
    const product = byId.get(id);
    const available =
      stockMap && Number.isInteger(stockMap[id]) ? stockMap[id] : product.stock;
    if (qty > available)
      throw new OrderError(
        409,
        "insufficient_stock",
        available <= 0
          ? `${product.name} está esgotada de momento.`
          : `Só temos ${available} unidade(s) de ${product.name}. Ajuste a quantidade.`
      );
    const lineTotalCents = product.priceCents * qty;
    totalCents += lineTotalCents;
    items.push({ product, qty, lineTotalCents });
  }

  return {
    items,
    totalCents,
    customer: { name, email, phone, delivery, message },
  };
}

/* Metadata da Stripe: valores até 500 caracteres. Guardamos as peças como
   "índice:quantidade" (ex.: "0:1,4:2") para caber sempre e reconstruir a
   encomenda no webhook sem depender do cliente. */
export function encodeItems(items) {
  return items
    .map(({ product, qty }) => `${CATALOG.indexOf(product)}:${qty}`)
    .join(",");
}

export function decodeItems(encoded) {
  if (!encoded || typeof encoded !== "string") return [];
  const out = [];
  for (const part of encoded.split(",")) {
    const [indexRaw, qtyRaw] = part.split(":");
    const product = CATALOG[Number(indexRaw)];
    const qty = Number(qtyRaw);
    if (product && Number.isInteger(qty) && qty > 0)
      out.push({ product, qty, lineTotalCents: product.priceCents * qty });
  }
  return out;
}

export function formatEUR(cents) {
  return (cents / 100).toLocaleString("pt-PT", {
    style: "currency",
    currency: "EUR",
  });
}

const meta = (v, max = 500) => clean(v, max);

/**
 * Constrói os parâmetros form-encoded para criar a Checkout Session.
 * Sem payment_method_types de propósito: métodos dinâmicos definidos no
 * Dashboard da Stripe (cartão + MB WAY, quando ativados lá).
 */
export function buildCheckoutForm({ order, siteOrigin, orderId, nowSeconds }) {
  const { items, totalCents, customer } = order;
  const form = new URLSearchParams();
  form.set("mode", "payment");
  form.set("locale", "pt");
  form.set("customer_email", customer.email);
  form.set("client_reference_id", orderId);
  form.set(
    "success_url",
    `${siteOrigin}/?pagamento=sucesso&pedido=${encodeURIComponent(orderId)}&session_id={CHECKOUT_SESSION_ID}`
  );
  form.set("cancel_url", `${siteOrigin}/?pagamento=cancelado`);
  // Sessão válida por 1 hora: limita encomendas abandonadas "a segurar" peças.
  form.set("expires_at", String(nowSeconds + 60 * 60));
  form.set("phone_number_collection[enabled]", "true");
  form.set("billing_address_collection", "auto");
  // Só pedir morada de envio quando o cliente escolhe envio.
  // Países: só PT por agora — decisão pendente (ilhas/internacional/portes).
  if (customer.delivery === "envio")
    form.set("shipping_address_collection[allowed_countries][0]", "PT");

  items.forEach(({ product, qty }, i) => {
    const prefix = `line_items[${i}]`;
    form.set(`${prefix}[quantity]`, String(qty));
    form.set(`${prefix}[price_data][currency]`, "eur");
    form.set(`${prefix}[price_data][unit_amount]`, String(product.priceCents));
    form.set(`${prefix}[price_data][product_data][name]`, product.name);
    form.set(
      `${prefix}[price_data][product_data][description]`,
      `Peça artesanal em Jesmonite · ${product.size}`
    );
    form.set(`${prefix}[price_data][product_data][metadata][product_id]`, product.id);
  });

  /* Chaves legíveis em português: a Stripe mostra a metadata tal e qual
     no e-mail de pagamento e no Dashboard — nada de customer_name/items 0:1.
     cod_pecas é a única chave interna (índice:quantidade, para o stock);
     o webhook lê também as chaves antigas, para sessões já criadas. */
  const metadata = {
    Origem: "afloressencia.com",
    Pedido: orderId,
    Cliente: meta(customer.name, 120),
    Entrega: DELIVERY_OPTIONS[customer.delivery] || customer.delivery,
    Pecas: meta(items.map(({ product, qty }) => `${product.name} × ${qty}`).join("; ")),
    Total: `${(totalCents / 100).toFixed(2).replace(".", ",")} EUR`,
    cod_pecas: encodeItems(items),
  };
  if (customer.phone) metadata.Telefone = meta(customer.phone, 40);
  if (customer.message) metadata.Mensagem = meta(customer.message, 400);
  for (const [key, value] of Object.entries(metadata)) {
    form.set(`metadata[${key}]`, value);
    // Repetir no PaymentIntent ajuda a reconciliar no Dashboard da Stripe.
    form.set(`payment_intent_data[metadata][${key}]`, value);
  }
  form.set(
    "payment_intent_data[description]",
    `A Floressência · encomenda ${orderId}`
  );
  return form;
}
