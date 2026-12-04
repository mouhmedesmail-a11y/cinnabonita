const CART_KEY = "cinnabonita_cart";
let cartInMemory = null;
window.activePromoCode = null;

function readRaw() {
  if (cartInMemory) return cartInMemory;
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(CART_KEY));
  } catch {
    return [];
  }
  if (!Array.isArray(saved)) return [];
  const lines = new Map();
  for (const item of saved) {
    if (typeof item?.productId !== "string" || typeof item.size !== "string") continue;
    const qty = Number(item.qty);
    if (!Number.isSafeInteger(qty) || qty < 1) continue;
    const addons = normalizeAddons(item.addons);
    const key = JSON.stringify([item.productId, item.size, addons]);
    const line = lines.get(key);
    if (line) line.qty += qty;
    else lines.set(key, { productId: item.productId, size: item.size, addons, qty });
  }
  return [...lines.values()];
}

function writeRaw(lines) {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(lines));
    cartInMemory = null;
  } catch {
    cartInMemory = lines;
  }
}

function normalizeAddons(addons) {
  if (!Array.isArray(addons)) return [];
  return [...new Set(addons.filter((id) => typeof id === "string" && id))].sort();
}

function makeAddonsKey(addons) {
  return normalizeAddons(addons).join(",");
}

function addToCart(productId, size, qty, addons) {
  const lines = readRaw();
  const q = qty || 1;
  const normAddons = normalizeAddons(addons);
  const key = normAddons.join(",");
  const existing = lines.find(
    (l) => l.productId === productId && l.size === size && makeAddonsKey(l.addons) === key
  );
  if (existing) {
    existing.qty += q;
  } else {
    lines.push({ productId, size, addons: normAddons, qty: q });
  }
  writeRaw(lines);
  updateCartBadge();
  renderCartDrawer();
}

function setQty(productId, size, qty, addonsKey = "") {
  const lines = readRaw();
  const line = lines.find(
    (l) => l.productId === productId && l.size === size && makeAddonsKey(l.addons) === addonsKey
  );
  if (!line) return;
  if (qty <= 0) {
    removeItem(productId, size, addonsKey);
  } else {
    line.qty = qty;
    writeRaw(lines);
    updateCartBadge();
    renderCartDrawer();
  }
}

function removeItem(productId, size, addonsKey = "") {
  const lines = readRaw().filter(
    (l) => !(l.productId === productId && l.size === size && makeAddonsKey(l.addons) === addonsKey)
  );
  writeRaw(lines);
  updateCartBadge();
  renderCartDrawer();
}

function clearCart() {
  writeRaw([]);
  window.activePromoCode = null;
  const promoInput = document.getElementById("promo-input");
  const promoMsg = document.getElementById("promo-msg");
  if (promoInput) promoInput.value = "";
  if (promoMsg) promoMsg.textContent = "";
  updateCartBadge();
  renderCartDrawer();
}

function getCartLines(products) {
  const data = products || window.productsData || {};
  const prods = data.products || [];
  const allAddons = data.addons || [];
  const raw = readRaw();
  const lines = [];

  raw.forEach((r) => {
    const p = prods.find((x) => x.id === r.productId);
    const basePrice = p?.prices?.[r.size];
    if (!p || p.available === false || !Number.isFinite(basePrice) || basePrice <= 0) return;
    const normAddons = normalizeAddons(r.addons);
    const addonObjs = normAddons
      .map((id) => allAddons.find((a) => a.id === id))
      .filter(Boolean);
    const addonsPrice = addonObjs.reduce((s, a) => s + (a.price || 0), 0);

    lines.push({
      productId: r.productId,
      size: r.size,
      addons: normAddons,
      addonsKey: normAddons.join(","),
      addonObjs,
      qty: r.qty,
      product: p,
      price: basePrice + addonsPrice
    });
  });

  return lines;
}

function cartCount() {
  return getCartLines().reduce((sum, line) => sum + line.qty, 0);
}

function cartTotal(products) {
  return getCartLines(products).reduce((s, l) => s + l.price * l.qty, 0);
}

function getCartPricing(products, settings) {
  const cfg = settings || window.settings || {};
  const lang = document.documentElement.lang || "ar";
  const subtotal = cartTotal(products);

  let discount = 0;
  const code = window.activePromoCode;
  if (code && cfg.promoCodes && Object.hasOwn(cfg.promoCodes, code)) {
    const promo = cfg.promoCodes[code];
    if (promo.type === "percent") {
      discount = Math.round((subtotal * promo.value) / 100);
    } else if (promo.type === "fixed") {
      discount = Math.min(subtotal, promo.value);
    }
  }

  let deliveryFee = 0;
  let areaName = "";
  const areaSelect = document.getElementById("f-area");
  const areas = cfg.deliveryAreas || [];
  if (areas.length > 0) {
    const selectedId = areaSelect && areaSelect.value ? areaSelect.value : areas[0].id;
    const found = areas.find((a) => a.id === selectedId) || areas[0];
    deliveryFee = found.fee || 0;
    areaName = (found.name && found.name[lang]) || found.id;
  }

  const grandTotal = Math.max(0, subtotal - discount) + deliveryFee;
  return { subtotal, discount, promoCode: code, deliveryFee, areaName, grandTotal };
}

function updateCartBadge() {
  const badge = document.querySelector(".cart-badge");
  if (badge) {
    badge.textContent = cartCount();
  }
}

function renderCartDrawer() {
  const drawer = document.getElementById("cart-drawer");
  if (!drawer) return;
  const lang = document.documentElement.lang || "ar";
  const prods = window.productsData;
  const lines = getCartLines(prods);
  const currency = escapeHtml(window.settings?.currency?.[lang]);
  const body = drawer.querySelector(".drawer-body");
  const controls = document.getElementById("drawer-controls");
  const summary = drawer.querySelector(".drawer-summary");
  const form = document.getElementById("checkout-form");

  if (!body) return;
  const focused = document.activeElement;
  const focusedAction = body.contains(focused) && focused.dataset.action ? focused.dataset : null;

  if (lines.length === 0) {
    body.innerHTML = `
      <div class="empty-state">
        <div class="icon">🛒</div>
        <h3>${window.t ? window.t("cart.empty.title", lang) : (lang === "ar" ? "السلة فارغة" : "Your Cart is Empty")}</h3>
        <p>${window.t ? window.t("cart.empty.msg", lang) : (lang === "ar" ? "لم تقم بإضافة أي أصناف بعد" : "No items added yet")}</p>
      </div>`;
    if (controls) controls.style.display = "none";
    if (summary) summary.style.display = "none";
    if (form) form.style.display = "none";
    if (drawer.classList.contains("open") && (focusedAction || drawer.contains(focused)) && !focused.getClientRects().length) {
      drawer.querySelector(".drawer-close").focus();
    }
    return;
  }

  if (controls) controls.style.display = "";
  if (summary) summary.style.display = "";
  if (form) form.style.display = "";

  body.innerHTML = lines.map((l) => {
    const name = escapeHtml(l.product.name?.[lang]);
    const img = escapeHtml(l.product.images?.[0]);
    const localizedSize = escapeHtml(sizeLabel(l.size));
    const itemAttrs = `data-id="${escapeHtml(l.productId)}" data-size="${escapeHtml(l.size)}" data-addons="${escapeHtml(l.addonsKey)}"`;
    const addonsHtml = l.addonObjs.length
      ? `<div class="line-addons">${l.addonObjs.map((a) => `+ ${escapeHtml(a.name?.[lang] || a.id)}`).join("، ")}</div>`
      : "";
    return `
      <div class="cart-line">
        <img loading="lazy" src="${img}" alt="" />
        <div class="line-info">
          <div class="line-name">${name} (${localizedSize})</div>
          ${addonsHtml}
          <div class="line-unit-price">${l.price} ${currency}</div>
        </div>
        <div class="line-qty">
          <button type="button" class="qty-btn" data-action="dec" ${itemAttrs} aria-label="${t("cart.quantity.decrease", lang)}">-</button>
          <span class="qty-num">${l.qty}</span>
          <button type="button" class="qty-btn" data-action="inc" ${itemAttrs} aria-label="${t("cart.quantity.increase", lang)}">+</button>
        </div>
        <div class="line-total">${l.price * l.qty} ${currency}</div>
        <button type="button" class="line-remove" data-action="remove" ${itemAttrs} aria-label="${t("cart.remove", lang)}">&times;</button>
      </div>`;
  }).join("");

  const pricing = getCartPricing(prods, window.settings);
  const subLabel = window.t ? window.t("cart.subtotal", lang) : "Subtotal";
  const delLabel = window.t ? window.t("cart.delivery", lang) : "Delivery";
  const discLabel = window.t ? window.t("cart.discount", lang) : "Discount";
  const totalLabel = window.t ? window.t("cart.total", lang) : "Total";

  const totalEl = drawer.querySelector(".drawer-total");
  if (totalEl) {
    let breakdown = `<div class="summary-row"><span>${subLabel}:</span> <span>${pricing.subtotal} ${currency}</span></div>`;
    if (pricing.discount > 0) {
      breakdown += `<div class="summary-row summary-discount"><span>${discLabel} (${escapeHtml(pricing.promoCode)}):</span> <span>-${pricing.discount} ${currency}</span></div>`;
    }
    breakdown += `<div class="summary-row"><span>${delLabel}:</span> <span>${pricing.deliveryFee} ${currency}</span></div>`;
    breakdown += `<div class="summary-row summary-grand"><span>${totalLabel}:</span> <span>${pricing.grandTotal} ${currency}</span></div>`;
    totalEl.innerHTML = breakdown;
  }

  const clearBtn = document.getElementById("clear-cart");
  if (clearBtn) {
    clearBtn.textContent = window.t ? window.t("cart.clear", lang) : (lang === "ar" ? "إفراغ السلة" : "Clear Cart");
  }

  const itemButtons = [...body.querySelectorAll("button[data-action]")];
  if (focusedAction) {
    const replacement = itemButtons.find(({ dataset }) =>
      dataset.id === focusedAction.id && dataset.size === focusedAction.size &&
      dataset.addons === focusedAction.addons && dataset.action === focusedAction.action
    );
    (replacement || drawer.querySelector(".drawer-close")).focus({ preventScroll: true });
  }
  itemButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-id");
      const size = btn.getAttribute("data-size");
      const addonsKey = btn.getAttribute("data-addons") || "";
      const action = btn.getAttribute("data-action");
      const line = lines.find((l) => l.productId === id && l.size === size && l.addonsKey === addonsKey);
      if (action === "inc") setQty(id, size, (line ? line.qty : 0) + 1, addonsKey);
      else if (action === "dec") setQty(id, size, (line ? line.qty : 0) - 1, addonsKey);
      else if (action === "remove") removeItem(id, size, addonsKey);
    });
  });
}

function openCart(opener = document.querySelector(".cart-btn")) {
  const d = document.getElementById("cart-drawer");
  const backdrop = document.getElementById("cart-backdrop");
  if (!d || d.classList.contains("open")) return;
  d.inert = false;
  d.classList.add("open");
  if (backdrop) backdrop.classList.add("open");
  document.querySelector(".cart-btn").setAttribute("aria-expanded", "true");
  document.body.style.overflow = "hidden";
  renderCartDrawer();
  activateStoreDialog(d, opener, closeCart);
}

function closeCart() {
  const d = document.getElementById("cart-drawer");
  const backdrop = document.getElementById("cart-backdrop");
  if (!d || !d.classList.contains("open")) return;
  d.classList.remove("open");
  d.inert = true;
  if (backdrop) backdrop.classList.remove("open");
  document.querySelector(".cart-btn").setAttribute("aria-expanded", "false");
  document.body.style.overflow = "";
  deactivateStoreDialog(d);
}

document.addEventListener("DOMContentLoaded", () => {
  const backdrop = document.getElementById("cart-backdrop");
  if (backdrop) backdrop.addEventListener("click", closeCart);

  const drawerCloseBtn = document.querySelector(".drawer-close");
  if (drawerCloseBtn) drawerCloseBtn.addEventListener("click", closeCart);

  const clearBtn = document.getElementById("clear-cart");
  if (clearBtn) clearBtn.addEventListener("click", clearCart);
});

window.addToCart = addToCart;
window.setQty = setQty;
window.removeItem = removeItem;
window.clearCart = clearCart;
window.getCartLines = getCartLines;
window.cartCount = cartCount;
window.cartTotal = cartTotal;
window.getCartPricing = getCartPricing;
window.updateCartBadge = updateCartBadge;
window.renderCartDrawer = renderCartDrawer;
window.openCart = openCart;
window.closeCart = closeCart;
