"use strict";
/* A Floressência — catálogo e encomenda direta pelo site (Web3Forms).
   Para atualizar preços/stock: edite a lista PRODUCTS abaixo e faça commit. */
const ORDER_EMAIL = "a.floressencia.oficial@gmail.com";
const ORDER_ENDPOINT = "https://api.web3forms.com/submit";
const WEB3FORMS_ACCESS_KEY = "a4768ba8-1f7b-46b5-82ec-75ff6b8cb81c"; // chave pública
/* Stripe Checkout (preparado, DESLIGADO): só mudar para true depois de a
   conta Stripe estar aprovada, os secrets estarem na Cloudflare e o webhook
   configurado — ver README. Com false, o fluxo atual (Web3Forms) não muda.
   O servidor tem a sua própria flag (STRIPE_CHECKOUT_ENABLED) como trava. */
const STRIPE_CHECKOUT_ENABLED = true;
const STRIPE_CHECKOUT_ENDPOINT = "/api/checkout";

const PRODUCTS = [
  { id:"bandeja-terra-nova", name:"Bandeja Terra Nova", size:"18 × 9,6 cm", price:35, stock:1, cat:"terra-nova bandejas",
    imgs:["assets/bandeja-terra-nova-1.jpg","assets/bandeja-terra-nova-2.jpg"] },
  { id:"bandeja-oval-terra-nova", name:"Bandeja Oval Terra Nova", size:"10 × 18 cm", price:30, stock:2, cat:"terra-nova bandejas",
    imgs:["assets/bandeja-oval-terra-nova.jpg"] },
  { id:"vaso-canelado", name:"Vaso Canelado", size:"18 × 8 × 4,5 cm", price:25, stock:2, cat:"vasos-objetos",
    imgs:["assets/vaso-canelado-1.jpg","assets/vaso-canelado-2.jpg"] },
  { id:"tigela-concha", name:"Tigela Concha", size:"5 × 15 cm", price:30, stock:2, cat:"tigelas-pratos",
    imgs:["assets/tigela-concha-1.jpg","assets/tigela-concha-2.jpg"] },
  { id:"bandeja-organica-folha-dourada", name:"Bandeja Orgânica Folha Dourada", size:"29 × 18 × 2 cm", price:40, stock:2, cat:"bandejas",
    imgs:["assets/bandeja-organica-1.jpg","assets/bandeja-organica-2.jpg"] },
  { id:"carrossel", name:"Carrossel", size:"10 × 4 × 11 cm", price:25, stock:2, cat:"vasos-objetos",
    imgs:["assets/carrossel-1.jpg","assets/carrossel-2.jpg"] },
  { id:"prato-ondulado", name:"Prato Ondulado", size:"4 × 13 cm", price:20, stock:2, cat:"tigelas-pratos",
    imgs:["assets/prato-ondulado-1.jpg","assets/prato-ondulado-2.jpg"] },
  { id:"vaso-borda-ondulada", name:"Vaso de Borda Ondulada", size:"5,6 × 8,4 cm", price:15, stock:1, cat:"vasos-objetos",
    imgs:["assets/vasinho-borda-ondulada-1.jpg","assets/vasinho-borda-ondulada-2.jpg"] },
  { id:"potiche-canelado-bandeja", name:"Potiche Canelado com Bandeja", size:"Potiche 18 × 4 cm · Bandeja 4 × 8,2 cm", price:25, stock:2, cat:"vasos-objetos bandejas",
    imgs:["assets/potiche-canelado-bandeja.jpg"] },
  { id:"tigela-canelada", name:"Tigela Canelada", size:"5,5 × 14,2 cm", price:25, stock:2, cat:"tigelas-pratos",
    imgs:["assets/tigela-canelada.jpg"] },
  { id:"prato-marmorizado", name:"Prato Marmorizado", size:"20,8 × 21,3 cm", price:35, stock:1, cat:"tigelas-pratos",
    imgs:["assets/prato-marmorizado.jpg"] },
  { id:"porta-objetos-nichos", name:"Porta-objetos de Nichos", size:"10 × 14,5 cm", price:15, stock:2, cat:"vasos-objetos",
    imgs:["assets/porta-objetos-nichos.jpg"] },
  { id:"tigela-lisa", name:"Tigela Lisa", size:"13 × 4 cm", price:15, stock:2, cat:"tigelas-pratos",
    imgs:["assets/tigela-lisa.jpg"] },
];

const $ = (s) => document.querySelector(s);
const eur = (n) => n.toLocaleString("pt-PT") + " €";
const byId = (id) => PRODUCTS.find((p) => p.id === id);
const cart = new Map(); // id -> quantidade

function stockLabel(p){
  if (p.stock <= 0) return "Esgotado";
  if (p.stock === 1) return "Última peça · 1 disponível";
  return p.stock + " disponíveis";
}

/* ---------- Catálogo ---------- */
let currentFilter = "todas";
function renderGrid(filter = currentFilter){
  currentFilter = filter;
  const grid = $("#grid");
  grid.innerHTML = "";
  PRODUCTS.filter((p) => filter === "todas" || p.cat.split(" ").includes(filter))
    .forEach((p) => {
      const card = document.createElement("article");
      card.className = "card";
      card.innerHTML = `
        <button class="card-photo" type="button" data-open="${p.id}" aria-label="Ver ${p.name}">
          <img src="${p.imgs[0]}" alt="${p.name}" loading="lazy" decoding="async" width="1200" height="1600">
        </button>
        <h3>${p.name}</h3>
        <p class="size">${p.size}</p>
        <p class="stock">${stockLabel(p)}</p>
        <p class="price">${eur(p.price)}</p>
        <button class="btn" type="button" data-open="${p.id}"${p.stock <= 0 ? " disabled" : ""}>${p.stock <= 0 ? "Esgotado" : "Ver e adicionar"}</button>`;
      grid.appendChild(card);
    });
}
document.querySelectorAll(".filter").forEach((b) =>
  b.addEventListener("click", () => {
    document.querySelectorAll(".filter").forEach((x) => { x.classList.remove("is-active"); x.setAttribute("aria-pressed", "false"); });
    b.classList.add("is-active"); b.setAttribute("aria-pressed", "true");
    renderGrid(b.dataset.filter);
  }));

/* ---------- Detalhe ---------- */
let detailId = null, detailQty = 1;
function openDetail(id){
  const p = byId(id); if (!p) return;
  detailId = id; detailQty = p.stock > 0 ? 1 : 0;
  $("#detailName").textContent = p.name;
  $("#detailSize").textContent = p.size;
  $("#detailStock").textContent = stockLabel(p);
  $("#detailPrice").textContent = eur(p.price);
  $("#detailQty").textContent = detailQty;
  const addBtn = $("#detailAdd");
  addBtn.disabled = p.stock <= 0;
  addBtn.textContent = p.stock <= 0 ? "Esgotado" : "Adicionar à seleção";
  const img = $("#detailImg");
  img.src = p.imgs[0]; img.alt = p.name;
  const thumbs = $("#detailThumbs");
  thumbs.innerHTML = "";
  if (p.imgs.length > 1) p.imgs.forEach((src, i) => {
    const t = document.createElement("button");
    t.type = "button"; t.className = i === 0 ? "is-active" : "";
    t.setAttribute("aria-label", "Foto " + (i + 1) + " de " + p.name); t.setAttribute("aria-pressed", i === 0 ? "true" : "false");
    t.innerHTML = `<img src="${src}" alt="" loading="lazy" decoding="async" width="1200" height="1600">`;
    t.addEventListener("click", () => {
      img.src = src;
      thumbs.querySelectorAll("button").forEach((x) => { x.classList.remove("is-active"); x.setAttribute("aria-pressed", "false"); });
      t.classList.add("is-active"); t.setAttribute("aria-pressed", "true");
    });
    thumbs.appendChild(t);
  });
  $("#detail").hidden = false;
  document.body.style.overflow = "hidden";
}
$("#detailMinus").addEventListener("click", () => {
  const p = byId(detailId);
  detailQty = Math.max(p && p.stock > 0 ? 1 : 0, detailQty - 1);
  $("#detailQty").textContent = detailQty;
});
$("#detailPlus").addEventListener("click", () => {
  const p = byId(detailId);
  detailQty = Math.min(p.stock, detailQty + 1); $("#detailQty").textContent = detailQty;
});
$("#detailAdd").addEventListener("click", () => {
  addToCart(detailId, detailQty);
  closeOverlays();
});

/* ---------- Seleção ---------- */
function addToCart(id, qty){
  const p = byId(id);
  if (!p || p.stock <= 0 || qty <= 0) { toast("Esta peça está esgotada de momento."); return; }
  const next = Math.min(p.stock, (cart.get(id) || 0) + qty);
  cart.set(id, next);
  renderCart();
  toast(p.name + " adicionada à sua seleção.");
}
function cartTotal(){
  let total = 0, count = 0;
  cart.forEach((qty, id) => { total += byId(id).price * qty; count += qty; });
  return { total, count };
}
function renderCart(){
  const wrap = $("#cartItems");
  wrap.innerHTML = "";
  cart.forEach((qty, id) => {
    const p = byId(id);
    const row = document.createElement("div");
    row.className = "cart-item";
    row.innerHTML = `
      <img src="${p.imgs[0]}" alt="${p.name}" loading="lazy" decoding="async" width="1200" height="1600">
      <div>
        <h4>${p.name}</h4>
        <p>${p.size} · ${eur(p.price)}</p>
        <button class="remove" type="button" data-remove="${id}" aria-label="Remover ${p.name} da seleção">Remover</button>
      </div>
      <div class="qty">
        <button type="button" data-dec="${id}" aria-label="Diminuir quantidade de ${p.name}">−</button>
        <output>${qty}</output>
        <button type="button" data-inc="${id}" aria-label="Aumentar quantidade de ${p.name}">+</button>
      </div>`;
    wrap.appendChild(row);
  });
  const { total, count } = cartTotal();
  $("#cartCount").textContent = count;
  $("#cartEmpty").hidden = count > 0;
  $("#cartFooter").hidden = count === 0;
  $("#cartTotal").textContent = eur(total);
}
document.addEventListener("click", (e) => {
  const open = e.target.closest("[data-open]");
  if (open) return openDetail(open.dataset.open);
  const inc = e.target.closest("[data-inc]"), dec = e.target.closest("[data-dec]"),
        rem = e.target.closest("[data-remove]");
  if (inc) { const p = byId(inc.dataset.inc);
    cart.set(p.id, Math.min(p.stock, cart.get(p.id) + 1)); renderCart(); }
  if (dec) { const id = dec.dataset.dec, q = cart.get(id) - 1;
    q <= 0 ? cart.delete(id) : cart.set(id, q); renderCart(); }
  if (rem) { cart.delete(rem.dataset.remove); renderCart(); }
  if (e.target.closest("[data-close]") || e.target.classList.contains("overlay")) closeOverlays();
});
function closeOverlays(){
  $("#detail").hidden = true; $("#cart").hidden = true;
  document.body.style.overflow = "";
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeOverlays(); });
$("#cartBtn").addEventListener("click", () => {
  if (cart.size > 0) $("#orderSuccess").hidden = true;
  renderCart(); $("#cart").hidden = false; document.body.style.overflow = "hidden";
});

/* ---------- Stripe Checkout (atrás de flag, desligado) ----------
   Quando ligado, o submit NÃO envia e-mail de encomenda: cria a sessão no
   servidor (/api/checkout, preços validados lá) e redireciona para a página
   de pagamento da Stripe (cartão/MB WAY). O e-mail da encomenda só chega ao
   Jose pelo webhook, depois do pagamento — sem encomendas por pagar. */
const PENDING_ORDER_KEY = "afloressencia-pending-order";

async function startStripeCheckout({ name, email, phone, fail }) {
  const submit = $("#orderSubmit");
  const err = $("#formError");
  err.hidden = true;
  $("#orderFallback").hidden = true;
  $("#orderSuccess").hidden = true;
  const delivery = $("#fDelivery").value;
  const message = $("#fMessage").value.trim();
  const items = [...cart.entries()].map(([id, qty]) => ({ id, qty }));
  // Guardar seleção/formulário para restaurar se o cliente cancelar na Stripe.
  try {
    sessionStorage.setItem(PENDING_ORDER_KEY, JSON.stringify({
      items, name, email, phone, delivery, message,
    }));
  } catch { /* sessionStorage indisponível: segue sem restaurar */ }

  const originalLabel = submit.textContent;
  submit.disabled = true;
  submit.textContent = "A preparar pagamento...";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(STRIPE_CHECKOUT_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ items, name, email, phone, delivery, message }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url)
      throw new Error(data.message || "Não foi possível iniciar o pagamento agora.");
    window.location.assign(data.url); // página hospedada da Stripe
  } catch (error) {
    fail(error && error.name === "AbortError"
      ? "O pagamento demorou demasiado a preparar. Tente outra vez."
      : (error.message || "Não foi possível iniciar o pagamento agora. Tente outra vez."));
    submit.disabled = false;
    submit.textContent = originalLabel;
  } finally {
    clearTimeout(timeout);
  }
}

/* Regresso da Stripe: ?pagamento=sucesso|cancelado.
   O sucesso aqui é só visual — quem confirma o pagamento é o webhook. */
function handlePaymentReturn() {
  const params = new URLSearchParams(window.location.search);
  const result = params.get("pagamento");
  if (result !== "sucesso" && result !== "cancelado") return;
  history.replaceState(null, "", window.location.pathname + window.location.hash);
  let pending = null;
  try {
    pending = JSON.parse(sessionStorage.getItem(PENDING_ORDER_KEY) || "null");
  } catch { pending = null; }

  if (result === "sucesso") {
    try { sessionStorage.removeItem(PENDING_ORDER_KEY); } catch { /* ok */ }
    cart.clear();
    renderCart();
    const success = $("#orderSuccess");
    const pedido = params.get("pedido");
    success.textContent =
      "Obrigado! Recebemos a sua encomenda" +
      (pedido ? ` n.º ${pedido}` : "") +
      ". Guarde este número. Vamos confirmar o pagamento e a entrega por e-mail em breve.";
    success.hidden = false;
    $("#cart").hidden = false;
    document.body.style.overflow = "hidden";
    toast("Obrigado pela sua encomenda!");
    return;
  }
  // Cancelado: restaurar seleção e dados para o cliente tentar outra vez.
  if (pending && Array.isArray(pending.items)) {
    cart.clear();
    pending.items.forEach(({ id, qty }) => {
      const p = byId(id);
      if (p) cart.set(id, Math.max(1, Math.min(p.stock, qty || 1)));
    });
    $("#fName").value = pending.name || "";
    $("#fEmail").value = pending.email || "";
    $("#fPhone").value = pending.phone || "";
    if (pending.delivery) $("#fDelivery").value = pending.delivery;
    $("#fMessage").value = pending.message || "";
  }
  renderCart();
  if (cart.size > 0) {
    $("#cart").hidden = false;
    document.body.style.overflow = "hidden";
  }
  toast("Pagamento cancelado. A sua seleção ficou guardada.");
}

/* Textos do modo pagamento — só aplicados quando a flag estiver ligada. */
function applyStripeCheckoutLabels() {
  if (!STRIPE_CHECKOUT_ENABLED) return;
  $("#orderSubmit").textContent = "Pagar com cartão ou MB WAY";
  const notes = document.querySelectorAll("#cartFooter .note");
  if (notes[0]) notes[0].textContent =
    "Total das peças. Se escolher envio, os portes são combinados depois da confirmação.";
  if (notes[1]) notes[1].textContent =
    "Pagamento seguro na página da Stripe (cartão ou MB WAY).";
  const steps = document.querySelectorAll(".steps-list li p");
  if (steps[1]) steps[1].textContent =
    "Preencha os seus dados e pague com cartão ou MB WAY na página segura da Stripe.";
  if (steps[2]) steps[2].textContent =
    "Confirmamos a encomenda, a entrega ou levantamento no Porto e, se for envio, os portes.";
}

/* ---------- Encomenda direta pelo site (Web3Forms) ---------- */
$("#orderForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("#fName").value.trim();
  const email = $("#fEmail").value.trim();
  const phone = $("#fPhone").value.trim();
  const err = $("#formError");
  const fallback = $("#orderFallback");
  const success = $("#orderSuccess");
  const submit = $("#orderSubmit");
  const fail = (text, focus) => {
    err.textContent = text; err.hidden = false;
    if (focus) $(focus).focus();
  };
  if (!name) return fail("Indique o seu nome para podermos confirmar a encomenda.", "#fName");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return fail("Indique um e-mail válido para podermos responder-lhe.", "#fEmail");
  if (cart.size === 0) return fail("A sua seleção está vazia.");
  if (STRIPE_CHECKOUT_ENABLED)
    return startStripeCheckout({ name, email, phone, fail });
  err.hidden = true;
  fallback.hidden = true;
  success.hidden = true;

  const lines = ["Olá, A Floressência!", "", "Gostaria de encomendar:", ""];
  cart.forEach((qty, id) => {
    const p = byId(id);
    lines.push(`• ${p.name} (${p.size}) — ${qty} × ${eur(p.price)} = ${eur(p.price * qty)}`);
  });
  lines.push("", "Total: " + eur(cartTotal().total),
    "(Portes e pagamento a combinar na confirmação.)", "",
    "Nome: " + name,
    "E-mail: " + email);
  if (phone) lines.push("Telefone: " + phone);
  lines.push("Entrega: " + $("#fDelivery").value);
  const msg = $("#fMessage").value.trim();
  if (msg) lines.push("Mensagem: " + msg);
  lines.push("", "Obrigado/a!");
  const message = lines.join("\n");

  // Fallback mailto, só mostrado se o envio direto falhar.
  $("#orderMailto").href = "mailto:" + ORDER_EMAIL +
    "?subject=" + encodeURIComponent("Nova encomenda — A Floressência") +
    "&body=" + encodeURIComponent(message);

  const payload = {
    access_key: WEB3FORMS_ACCESS_KEY,
    subject: "Nova encomenda — A Floressência",
    from_name: "Site A Floressência",
    name,
    email,
    phone,
    message,
    replyto: email,
  };

  const originalLabel = submit.textContent;
  submit.disabled = true;
  submit.textContent = "A enviar...";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(ORDER_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success !== true)
      throw new Error(data.message || ("HTTP " + res.status));
    cart.clear();
    e.target.reset();
    renderCart();
    success.hidden = false;
    toast("Encomenda enviada! Vamos confirmar consigo em breve.");
  } catch (error) {
    fail(error && error.name === "AbortError"
      ? "O envio demorou demasiado e foi interrompido. Tente outra vez ou use o botão abaixo."
      : "Não foi possível enviar a encomenda agora. Tente outra vez ou use o botão abaixo.");
    fallback.hidden = false;
  } finally {
    clearTimeout(timeout);
    submit.disabled = false;
    submit.textContent = originalLabel;
  }
});
let toastTimer;
function toast(text){
  const t = $("#toast");
  t.textContent = text; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3200);
}

/* Stock real do servidor (KV via /api/stock). Se falhar, fica o stock
   do catálogo acima. Esgotado (0) deixa de ser comprável na UI. */
async function refreshStock(){
  try {
    const res = await fetch("/api/stock", { headers: { Accept: "application/json" } });
    if (!res.ok) return;
    const data = await res.json();
    if (!data || typeof data.stock !== "object") return;
    let changed = false;
    PRODUCTS.forEach((p) => {
      const qty = data.stock[p.id];
      if (Number.isInteger(qty) && qty >= 0 && qty !== p.stock) {
        p.stock = qty; changed = true;
      }
      // Seleção nunca acima do stock real.
      if (cart.has(p.id)) {
        if (p.stock <= 0) cart.delete(p.id);
        else if (cart.get(p.id) > p.stock) cart.set(p.id, p.stock);
      }
    });
    if (!changed) return;
    renderGrid();
    renderCart();
    if (detailId && !$("#detail").hidden) openDetail(detailId);
  } catch { /* sem rede/endpoint: mantém catálogo */ }
}

$("#year").textContent = new Date().getFullYear();
renderGrid();
renderCart();
applyStripeCheckoutLabels();
handlePaymentReturn();
refreshStock();

/* ---------- Carrossel de peças ---------- */
(function carousel(){
  const track = $("#carouselTrack"), dots = $("#carouselDots");
  if (!track) return;
  const featured = ["bandeja-terra-nova","tigela-concha","vaso-canelado","bandeja-organica-folha-dourada","prato-marmorizado","carrossel"]
    .map(byId).filter(Boolean);
  featured.forEach((p, i) => {
    const fig = document.createElement("figure");
    fig.className = "slide";
    fig.innerHTML = `<img src="${p.imgs[0]}" alt="${p.name}" ${i ? 'loading="lazy"' : 'fetchpriority="low"'} decoding="async" width="1200" height="1600" data-open="${p.id}">
      <figcaption><strong>${p.name}</strong><span>${eur(p.price)}</span></figcaption>`;
    track.appendChild(fig);
    const d = document.createElement("button");
    d.type = "button"; d.setAttribute("aria-label", "Ver " + p.name);
    d.addEventListener("click", () => go(i, true));
    dots.appendChild(d);
  });
  let idx = 0, timer;
  function go(i, manual){
    idx = (i + featured.length) % featured.length;
    track.style.transform = `translateX(-${idx * 100}%)`;
    dots.querySelectorAll("button").forEach((d, j) => { d.classList.toggle("is-active", j === idx); d.setAttribute("aria-current", j === idx ? "true" : "false"); });
    if (manual) restart();
  }
  function restart(){ clearInterval(timer); timer = setInterval(() => go(idx + 1), 4500); }
  $("#carouselPrev").addEventListener("click", () => go(idx - 1, true));
  $("#carouselNext").addEventListener("click", () => go(idx + 1, true));
  const box = $("#carousel");
  box.addEventListener("mouseenter", () => clearInterval(timer));
  box.addEventListener("mouseleave", restart);
  let startX = null;
  box.addEventListener("touchstart", (e) => { startX = e.touches[0].clientX; }, { passive: true });
  box.addEventListener("touchend", (e) => {
    if (startX === null) return;
    const dx = e.changedTouches[0].clientX - startX;
    if (Math.abs(dx) > 40) go(idx + (dx < 0 ? 1 : -1), true);
    startX = null;
  }, { passive: true });
  go(0); restart();
})();

/* ============================================================
   NATAL 2026 (removível): neve suave dourada/branca.
   Poucas partículas, pointer-events:none (no CSS), pausa com a
   aba oculta e não corre com prefers-reduced-motion.
   Para remover: apagar este bloco + ver nota em styles.css.
   ============================================================ */
(function natalSnow(){
  const canvas = document.getElementById("snow");
  if (!canvas || !canvas.getContext) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ctx = canvas.getContext("2d");
  const COLORS = ["255,255,255", "255,227,163", "243,214,170", "233,205,244"];
  let w = 0, h = 0, flakes = [], raf = null, last = 0;

  function resize(){
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.max(14, Math.min(42, Math.round((w * h) / 42000)));
    flakes = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.7 + Math.random() * 1.4,
      speed: 8 + Math.random() * 15,           // px/s, queda muito lenta
      sway: 4 + Math.random() * 9,             // amplitude do balanço
      phase: Math.random() * Math.PI * 2,
      alpha: 0.18 + Math.random() * 0.32,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
    }));
  }

  function frame(t){
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016);
    last = t;
    ctx.clearRect(0, 0, w, h);
    for (const f of flakes){
      f.y += f.speed * dt;
      f.phase += dt * 0.45;
      if (f.y > h + 4){ f.y = -4; f.x = Math.random() * w; }
      const x = f.x + Math.sin(f.phase) * f.sway * 0.35;
      const twinkle = 0.75 + 0.25 * Math.sin(f.phase * 2.3);
      ctx.beginPath();
      ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${f.color},${(f.alpha * twinkle).toFixed(3)})`;
      ctx.fill();
    }
    ctx.shadowBlur = 0;
  }

  function start(){ if (raf === null){ last = 0; raf = requestAnimationFrame(frame); } }
  function stop(){ if (raf !== null){ cancelAnimationFrame(raf); raf = null; } }

  resize();
  start();
  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 180);
  }, { passive: true });
  document.addEventListener("visibilitychange", () => {
    document.hidden ? stop() : start();
  });
})();
