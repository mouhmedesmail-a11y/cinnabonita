import { productAddons, validMoney } from "./catalog.js";

export function normalizeAddons(addons) {
  return Array.isArray(addons) ? [...new Set(addons.filter((id) => typeof id === "string" && id))].sort() : [];
}

export function priceSelection(catalog, product, size, selected) {
  const basePrice = product?.prices?.[size];
  if (!product?.available || !validMoney(basePrice) || basePrice <= 0) return null;
  const ids = normalizeAddons(selected);
  const addons = productAddons(catalog, product).filter(({ id }) => ids.includes(id));
  return { price: money(basePrice + addons.reduce((sum, addon) => sum + addon.price, 0)), addons };
}

function money(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function reconcileCart(rows, catalog) {
  const lines = [];
  const changes = [];
  if (!catalog) return { lines, changes };
  for (const row of rows) {
    const product = catalog.products.find(({ id }) => id === row.productId);
    const selection = priceSelection(catalog, product, row.size, row.addons);
    const addons = normalizeAddons(row.addons);
    if (!selection) {
      changes.push({ type: "unavailable", row, product });
      continue;
    }
    if (selection.addons.length !== addons.length) changes.push({ type: "addons", row, product });
    if (validMoney(row.unitPrice) && row.unitPrice !== selection.price) changes.push({ type: "price", row, product });
    lines.push({ ...row, addons, addonsKey: addons.join(","), addonObjs: selection.addons, price: selection.price, product });
  }
  return { lines, changes };
}

export function priceOrder(lines, settings, fulfillment, code) {
  const subtotal = money(lines.reduce((sum, line) => sum + line.price * line.qty, 0));
  const promo = code && Object.hasOwn(settings.promoCodes || {}, code) ? settings.promoCodes[code] : null;
  const discount = promo?.type === "percent" ? Math.round(subtotal * promo.value / 100) :
    promo?.type === "fixed" ? Math.min(subtotal, promo.value) : 0;
  const deliveryFee = fulfillment?.fee ?? null;
  return { subtotal, discount, promoCode: promo ? code : null, deliveryFee,
    areaName: fulfillment?.name || "", grandTotal: deliveryFee === null ? null : money(Math.max(0, subtotal - discount) + deliveryFee) };
}
