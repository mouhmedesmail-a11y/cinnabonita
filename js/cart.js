import { sizeName, validMoney } from "./catalog.js";
import { getFulfillment } from "./checkout.js";
import { normalizeAddons, priceOrder, priceSelection, reconcileCart } from "./pricing.js";
import { activateStoreDialog, deactivateStoreDialog } from "./dialog.js";
import { t } from "./i18n.js";
import { escapeHtml } from "./ui.js";

const CART_KEY = "cinnabonita_cart";
let cartInMemory = null;
let activePromoCode = null;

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
    else lines.set(key, { productId: item.productId, size: item.size, addons, qty,
      ...(validMoney(item.unitPrice) ? { unitPrice: item.unitPrice } : {}) });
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

function makeAddonsKey(addons) {
  return normalizeAddons(addons).join(",");
}

export function addToCart(productId, size, qty, addons) {
  const product = catalog?.products.find(({ id }) => id === productId);
  const selection = catalog && priceSelection(catalog, product, size, addons);
  if (!selection) return;
  const lines = readRaw();
  const q = qty || 1;
  const normAddons = normalizeAddons(selection.addons.map(({ id }) => id));
  const key = normAddons.join(",");
  const existing = lines.find(
    (l) => l.productId === productId && l.size === size && makeAddonsKey(l.addons) === key
  );
  if (existing) {
    existing.qty += q;
  } else {
    lines.push({ productId, size, addons: normAddons, qty: q, unitPrice: selection.price });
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
  activePromoCode = null;
  const promoInput = document.getElementById("promo-input");
  const promoMsg = document.getElementById("promo-msg");
  if (promoInput) promoInput.value = "";
  if (promoMsg) promoMsg.textContent = "";
  updateCartBadge();
  renderCartDrawer();
}

let catalog = null;
let settings = null;

export function configureCart(nextCatalog, nextSettings) {
  catalog = nextCatalog;
  settings = nextSettings;
  const stored = readRaw();
  let upgraded = false;
  const rows = stored.map((row) => {
    if (row.unitPrice !== undefined) return row;
    const product = catalog.products.find(({ id }) => id === row.productId);
    const selection = priceSelection(catalog, product, row.size, row.addons);
    if (!selection) return row;
    upgraded = true;
    return { ...row, unitPrice: selection.price };
  });
  if (upgraded) writeRaw(rows);
}

export function setPromoCode(code) {
  activePromoCode = code;
}

export function currentFulfillment() {
  if (!settings) return null;
  const method = document.getElementById("f-fulfillment").value;
  const area = document.getElementById("f-area").value;
  return getFulfillment(settings, method, area, document.documentElement.lang);
}

export function getCartLines() {
  return reconcileCart(readRaw(), catalog).lines;
}

export function getCartPricing(lines = getCartLines()) {
  return priceOrder(lines, settings || {}, currentFulfillment(), activePromoCode);
}

export function updateCartBadge() {
  const badge = document.querySelector(".cart-badge");
  if (badge) {
    badge.textContent = getCartLines().reduce((sum, line) => sum + line.qty, 0);
  }
}

export function renderCartDrawer() {
  const drawer = document.getElementById("cart-drawer");
  if (!drawer) return;
  const lang = document.documentElement.lang || "ar";
  const { lines, changes } = reconcileCart(readRaw(), catalog);
  const currency = escapeHtml(settings?.currency?.[lang]);
  const body = drawer.querySelector(".drawer-body");
  const controls = document.getElementById("drawer-controls");
  const summary = drawer.querySelector(".drawer-summary");
  const form = document.getElementById("checkout-form");

  if (!body) return;
  const notice = document.getElementById("cart-changes");
  notice.textContent = ["price", "addons", "unavailable"].filter((type) => changes.some((entry) => entry.type === type)).map((type) => {
    const entries = changes.filter((entry) => entry.type === type);
    const names = [...new Set(entries.map(({ product, row }) => product?.name[lang] || row.productId))];
    return `${t(`cart.change.${type}`, lang)} ${names.join(lang === "ar" ? "، " : ", ")}`;
  }).join("\n");
  notice.hidden = !changes.length;
  const focused = document.activeElement;
  const focusedAction = body.contains(focused) && focused.dataset.action ? focused.dataset : null;

  if (lines.length === 0) {
    body.innerHTML = `
      <div class="empty-state">
        <div class="icon">🛒</div>
        <h3>${t("cart.empty.title", lang)}</h3>
        <p>${t("cart.empty.msg", lang)}</p>
      </div>`;
    if (controls) controls.style.display = "none";
    if (summary) {
      summary.style.display = changes.length ? "" : "none";
      summary.querySelector(".drawer-total").replaceChildren();
    }
    if (form) form.style.display = "none";
    document.getElementById("clear-cart").hidden = !changes.length;
    if (drawer.classList.contains("open") && (focusedAction || drawer.contains(focused)) && !focused.getClientRects().length) {
      drawer.querySelector(".drawer-close").focus();
    }
    return;
  }

  if (controls) controls.style.display = "";
  if (summary) summary.style.display = "";
  if (form) form.style.display = "";
  document.getElementById("clear-cart").hidden = false;

  body.innerHTML = lines.map((l) => {
    const name = escapeHtml(l.product.name?.[lang]);
    const img = escapeHtml(l.product.images?.[0]);
    const localizedSize = escapeHtml(sizeName(catalog, l.size, lang));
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

  const pricing = getCartPricing(lines);
  const subLabel = t("cart.subtotal", lang);
  const delLabel = t("cart.delivery", lang);
  const discLabel = t("cart.discount", lang);
  const totalLabel = t("cart.total", lang);

  const totalEl = drawer.querySelector(".drawer-total");
  if (totalEl) {
    let breakdown = `<div class="summary-row"><span>${subLabel}:</span> <span>${pricing.subtotal} ${currency}</span></div>`;
    if (pricing.discount > 0) {
      breakdown += `<div class="summary-row summary-discount"><span>${discLabel} (${escapeHtml(pricing.promoCode)}):</span> <span>-${pricing.discount} ${currency}</span></div>`;
    }
    const formatAmount = (value) => value === null ? "—" : `${value} ${currency}`;
    breakdown += `<div class="summary-row"><span>${delLabel}:</span> <span>${formatAmount(pricing.deliveryFee)}</span></div>`;
    breakdown += `<div class="summary-row summary-grand"><span>${totalLabel}:</span> <span>${formatAmount(pricing.grandTotal)}</span></div>`;
    totalEl.innerHTML = breakdown;
  }

  const clearBtn = document.getElementById("clear-cart");
  if (clearBtn) {
    clearBtn.textContent = t("cart.clear", lang);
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

export function openCart(opener = document.querySelector(".cart-btn")) {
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
