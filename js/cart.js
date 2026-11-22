const CART_KEY = "cinnabonita_cart";

function readRaw() {
  try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; }
  catch { return []; }
}

function writeRaw(lines) {
  localStorage.setItem(CART_KEY, JSON.stringify(lines));
}

function addToCart(productId, size, qty) {
  const lines = readRaw();
  const q = qty || 1;
  const existing = lines.find((l) => l.productId === productId && l.size === size);
  if (existing) existing.qty += q;
  else lines.push({ productId, size, qty: q });
  writeRaw(lines);
  updateCartBadge();
  renderCartDrawer();
}

function setQty(productId, size, qty) {
  const lines = readRaw();
  const line = lines.find((l) => l.productId === productId && l.size === size);
  if (!line) return;
  if (qty <= 0) removeItem(productId, size);
  else { line.qty = qty; writeRaw(lines); updateCartBadge(); renderCartDrawer(); }
}

function removeItem(productId, size) {
  const lines = readRaw().filter((l) => !(l.productId === productId && l.size === size));
  writeRaw(lines);
  updateCartBadge();
  renderCartDrawer();
}

function clearCart() {
  writeRaw([]);
  updateCartBadge();
  renderCartDrawer();
}

function getCartLines(products) {
  const prods = (products && products.products) || (window.productsData && window.productsData.products) || [];
  const raw = readRaw();
  const lines = [];
  raw.forEach((r) => {
    const p = prods.find((x) => x.id === r.productId);
    if (!p) return; // drop missing
    const price = p.prices && p.prices[r.size];
    lines.push({ productId: r.productId, size: r.size, qty: r.qty, product: p, price: typeof price === "number" ? price : 0 });
  });
  // merge duplicates
  const merged = [];
  lines.forEach((l) => {
    const ex = merged.find((m) => m.productId === l.productId && m.size === l.size);
    if (ex) ex.qty += l.qty;
    else merged.push({ ...l });
  });
  return merged;
}

function cartCount() {
  return readRaw().reduce((s, i) => s + (i.qty || 0), 0);
}

function cartTotal(products) {
  return getCartLines(products).reduce((s, l) => s + l.price * l.qty, 0);
}

function updateCartBadge() {
  const badge = document.querySelector(".cart-badge");
  if (badge) badge.textContent = cartCount();
}

function renderCartDrawer() {
  const drawer = document.getElementById("cart-drawer");
  if (!drawer) return;
  const lang = document.documentElement.lang || "ar";
  const prods = window.productsData;
  const lines = getCartLines(prods);
  const currency = window.settings && window.settings.currency ? window.settings.currency[lang] : "";
  const body = drawer.querySelector(".drawer-body");
  body.innerHTML = lines.map((l) => {
    const name = (l.product.name && l.product.name[lang]) || "";
    const img = (l.product.images && l.product.images[0]) || "";
    return `
      <div class="cart-line">
        <img loading="lazy" src="${img}" alt="${name}" />
        <div class="line-info">
          <div>${name} (${l.size})</div>
          <div>${l.price} ${currency}</div>
        </div>
        <div class="line-qty">
          <button data-action="dec" data-id="${l.productId}" data-size="${l.size}">-</button>
          <span>${l.qty}</span>
          <button data-action="inc" data-id="${l.productId}" data-size="${l.size}">+</button>
        </div>
        <div class="line-total">${l.price * l.qty} ${currency}</div>
        <button data-action="remove" data-id="${l.productId}" data-size="${l.size}">&times;</button>
      </div>`;
  }).join("");
  const total = cartTotal(prods);
  drawer.querySelector(".drawer-total").textContent = `${lang === "ar" ? "المجموع" : "Total"}: ${total} ${currency}`;
  body.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-id");
      const size = btn.getAttribute("data-size");
      const action = btn.getAttribute("data-action");
      const line = lines.find((l) => l.productId === id && l.size === size);
      if (action === "inc") setQty(id, size, (line ? line.qty : 0) + 1);
      else if (action === "dec") setQty(id, size, (line ? line.qty : 0) - 1);
      else if (action === "remove") removeItem(id, size);
    });
  });
}

function openCart() { const d = document.getElementById("cart-drawer"); if (d) { d.classList.add("open"); document.body.style.overflow = "hidden"; } }
function closeCart() { const d = document.getElementById("cart-drawer"); if (d) { d.classList.remove("open"); document.body.style.overflow = ""; } }
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeCart(); });
document.addEventListener("click", (e) => {
  const d = document.getElementById("cart-drawer");
  if (d && d.classList.contains("open") && e.target === d) closeCart();
});

window.addToCart = addToCart;
window.setQty = setQty;
window.removeItem = removeItem;
window.clearCart = clearCart;
window.getCartLines = getCartLines;
window.cartCount = cartCount;
window.cartTotal = cartTotal;
window.updateCartBadge = updateCartBadge;
window.renderCartDrawer = renderCartDrawer;
window.openCart = openCart;
window.closeCart = closeCart;
