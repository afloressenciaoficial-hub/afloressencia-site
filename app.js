"use strict";
/* A Floressência — catálogo e encomenda direta pelo site (Web3Forms).
   Para atualizar preços/stock: edite a lista PRODUCTS abaixo e faça commit. */
const ORDER_EMAIL = "a.floressencia.oficial@gmail.com";
const ORDER_ENDPOINT = "https://api.web3forms.com/submit";
const WEB3FORMS_ACCESS_KEY = "a4768ba8-1f7b-46b5-82ec-75ff6b8cb81c"; // chave pública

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
  { id:"vaso-borda-ondulada", name:"Vaso de Borda Ondulada", size:"5,6 × 8,4 cm", price:15, stock:2, cat:"vasos-objetos",
    imgs:["assets/vasinho-borda-ondulada-1.jpg","assets/vasinho-borda-ondulada-2.jpg"] },
  { id:"potiche-canelado-bandeja", name:"Potiche Canelado com Bandeja", size:"Potiche 18 × 4 cm · Bandeja 4 × 8,2 cm", price:25, stock:2, cat:"vasos-objetos bandejas",
    imgs:["assets/potiche-canelado-bandeja.jpg"] },
  { id:"tigela-canelada", name:"Tigela Canelada", size:"5,5 × 14,2 cm", price:25, stock:2, cat:"tigelas-pratos",
    imgs:["assets/tigela-canelada.jpg"] },
  { id:"prato-marmorizado", name:"Prato Marmorizado", size:"20,8 × 21,3 cm", price:35, stock:2, cat:"tigelas-pratos",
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
function renderGrid(filter = "todas"){
  const grid = $("#grid");
  grid.innerHTML = "";
  PRODUCTS.filter((p) => filter === "todas" || p.cat.split(" ").includes(filter))
    .forEach((p) => {
      const card = document.createElement("article");
      card.className = "card";
      card.innerHTML = `
        <img src="${p.imgs[0]}" alt="${p.name}" loading="lazy" width="1200" height="1600" data-open="${p.id}">
        <h3>${p.name}</h3>
        <p class="size">${p.size}</p>
        <p class="stock">${stockLabel(p)}</p>
        <p class="price">${eur(p.price)}</p>
        <button class="btn" type="button" data-open="${p.id}">Ver e adicionar</button>`;
      grid.appendChild(card);
    });
}
document.querySelectorAll(".filter").forEach((b) =>
  b.addEventListener("click", () => {
    document.querySelectorAll(".filter").forEach((x) => x.classList.remove("is-active"));
    b.classList.add("is-active");
    renderGrid(b.dataset.filter);
  }));

/* ---------- Detalhe ---------- */
let detailId = null, detailQty = 1;
function openDetail(id){
  const p = byId(id); if (!p) return;
  detailId = id; detailQty = 1;
  $("#detailName").textContent = p.name;
  $("#detailSize").textContent = p.size;
  $("#detailStock").textContent = stockLabel(p);
  $("#detailPrice").textContent = eur(p.price);
  $("#detailQty").textContent = detailQty;
  const img = $("#detailImg");
  img.src = p.imgs[0]; img.alt = p.name;
  const thumbs = $("#detailThumbs");
  thumbs.innerHTML = "";
  if (p.imgs.length > 1) p.imgs.forEach((src, i) => {
    const t = document.createElement("button");
    t.type = "button"; t.className = i === 0 ? "is-active" : "";
    t.setAttribute("aria-label", "Foto " + (i + 1) + " de " + p.name);
    t.innerHTML = `<img src="${src}" alt="">`;
    t.addEventListener("click", () => {
      img.src = src;
      thumbs.querySelectorAll("button").forEach((x) => x.classList.remove("is-active"));
      t.classList.add("is-active");
    });
    thumbs.appendChild(t);
  });
  $("#detail").hidden = false;
  document.body.style.overflow = "hidden";
}
$("#detailMinus").addEventListener("click", () => {
  detailQty = Math.max(1, detailQty - 1); $("#detailQty").textContent = detailQty;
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
      <img src="${p.imgs[0]}" alt="${p.name}">
      <div>
        <h4>${p.name}</h4>
        <p>${p.size} · ${eur(p.price)}</p>
        <button class="remove" type="button" data-remove="${id}">Remover</button>
      </div>
      <div class="qty">
        <button type="button" data-dec="${id}" aria-label="Diminuir">−</button>
        <output>${qty}</output>
        <button type="button" data-inc="${id}" aria-label="Aumentar">+</button>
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

$("#year").textContent = new Date().getFullYear();
renderGrid();
renderCart();

/* ---------- Carrossel de peças ---------- */
(function carousel(){
  const track = $("#carouselTrack"), dots = $("#carouselDots");
  if (!track) return;
  const featured = ["bandeja-terra-nova","tigela-concha","vaso-canelado","bandeja-organica-folha-dourada","prato-marmorizado","carrossel"]
    .map(byId).filter(Boolean);
  featured.forEach((p, i) => {
    const fig = document.createElement("figure");
    fig.className = "slide";
    fig.innerHTML = `<img src="${p.imgs[0]}" alt="${p.name}" ${i ? 'loading="lazy"' : ""} data-open="${p.id}">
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
    dots.querySelectorAll("button").forEach((d, j) => d.classList.toggle("is-active", j === idx));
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
