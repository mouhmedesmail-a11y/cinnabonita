import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { catalogErrors } from "../js/catalog.js";
import { reconcileCart, priceOrder, priceSelection } from "../js/pricing.js";
import { getFulfillment, getOrderTiming, validateCheckout } from "../js/checkout.js";
import { buildOrderMessage } from "../js/whatsapp.js";

const catalog = JSON.parse(await readFile(new URL("../data/products.json", import.meta.url), "utf8"));
const settings = JSON.parse(await readFile(new URL("../data/settings.json", import.meta.url), "utf8"));
const pickupSettings = { ...settings, pickup: { enabled: true, address: { ar: "موقع تجريبي", en: "Test branch" } } };
const caramel = catalog.products.find(({ id }) => id === "caramel");
const custom = { ...caramel, id: "test-box", category: "boxes", prices: { large: 200 }, addonIds: [] };
const data = { ...catalog, products: [...catalog.products, custom] };

test("each product can have one size and no add-ons", () => {
  assert.deepEqual(catalogErrors(data), []);
  assert.equal(priceSelection(data, custom, "medium", []), null);
  assert.deepEqual(priceSelection(data, custom, "large", ["extra-caramel"]), { price: 200, addons: [] });
});

test("catalog errors explain the product and field, including missing images and duplicate ids", () => {
  const bad = { ...custom, prices: { large: -10 } };
  const errors = catalogErrors({ ...data, products: [bad, bad] }, () => false);
  assert.ok(errors.some((error) => error.includes("test-box") && error.includes("prices.large")));
  assert.ok(errors.some((error) => error.includes("test-box") && error.includes("images")));
  assert.ok(errors.some((error) => error.includes("test-box") && error.includes("duplicate")));
});

test("legacy cart lines still load and old snapshots report price or availability changes", () => {
  const rows = [
    { productId: "caramel", size: "large", qty: 2, addons: ["extra-caramel"], unitPrice: 82 },
    { productId: "test-box", size: "large", qty: 1 },
    { productId: "removed", size: "medium", qty: 1 }
  ];
  const { lines, changes } = reconcileCart(rows, data);
  assert.deepEqual(lines.map(({ price }) => price), [85, 200]);
  assert.deepEqual(changes.map(({ type }) => type), ["price", "unavailable"]);
  assert.equal(priceOrder(lines, settings, getFulfillment(settings, "delivery", "maadi"), "WELCOME10").grandTotal, 358);
  assert.equal(priceOrder(lines, settings, null, null).grandTotal, null);
});

test("pickup requires a deliberate choice and contact info; delivery also requires an address", () => {
  assert.equal(getFulfillment(settings, "", "maadi"), null);
  assert.equal(getFulfillment(settings, "delivery", ""), null);
  assert.equal(getFulfillment(settings, "pickup", ""), null);
  const pickup = getFulfillment(pickupSettings, "pickup", "");
  const delivery = getFulfillment(settings, "delivery", "maadi");
  const customer = { name: "عميل", phone: "٠١٠ ٠٠٠٠ ٠٠٠٠", address: "" };
  assert.equal(pickup.fee, 0);
  assert.deepEqual(validateCheckout(customer, pickup).errors, {});
  assert.equal(validateCheckout(customer, pickup).customer.phone, "01000000000");
  assert.equal(validateCheckout(customer, delivery).errors.address, "validation.required");
  assert.equal(validateCheckout({ ...customer, phone: "-------" }, pickup).errors.phone, "validation.phone");
  assert.equal(validateCheckout(customer, null).errors.fulfillment, "validation.fulfillment");
});

test("Cairo hours support deferred orders and closure according to the configured policy", () => {
  const morning = new Date("2026-12-04T06:00:00Z");
  const defer = getOrderTiming({ ...settings, afterHours: "defer" }, morning);
  assert.equal(defer.open, false);
  assert.equal(defer.allowed, true);
  assert.deepEqual(defer.next, { day: "today", hour: 10 });
  assert.equal(getOrderTiming({ ...settings, afterHours: "block" }, morning).allowed, false);
  assert.equal(getOrderTiming(settings, new Date("2026-12-04T12:00:00Z")).open, true);
  const overnight = { ...settings, storeHours: { openHour: 22, closeHour: 4 }, afterHours: "block" };
  assert.equal(getOrderTiming(overnight, new Date("2026-12-04T23:00:00Z")).open, true);
});

test("WhatsApp pickup message omits the customer address and mentions deferred review", () => {
  const pickup = getFulfillment(pickupSettings, "pickup", "");
  const { lines } = reconcileCart([{ productId: "caramel", size: "medium", qty: 1 }], catalog);
  const message = buildOrderMessage("en", settings, lines, { name: "Test", phone: "01000000000", address: "" },
    priceOrder(lines, settings, pickup, null), { fulfillment: pickup, timingNote: "Review starts today at 10:00" });
  assert.match(message, /Store Pickup/);
  assert.match(message, /Review starts today at 10:00/);
  assert.doesNotMatch(message, /^Address:/m);
});

for (const [lang, code, grandTotal] of [["ar", "WELCOME10", 178], ["en", "CINNA20", 175]]) {
  test(`delivery checkout matches the cart in ${lang}`, () => {
    const fulfillment = getFulfillment(settings, "delivery", "maadi", lang);
    const { customer, errors } = validateCheckout({ name: "Test", phone: "٠١٠٠٠٠٠٠٠٠٠", address: "Test street", notes: "Test notes" }, fulfillment);
    assert.deepEqual(errors, {});
    const { lines } = reconcileCart([{ productId: "caramel", size: "large", qty: 2, addons: ["extra-caramel"] }], catalog);
    const pricing = priceOrder(lines, settings, fulfillment, code);
    assert.equal(pricing.grandTotal, grandTotal);
    const message = buildOrderMessage(lang, settings, lines, customer, pricing, { fulfillment, catalog });
    assert.ok(message.includes(fulfillment.name));
    assert.ok(message.includes(String(grandTotal)));
    assert.ok(message.includes("Test street"));
    assert.ok(message.includes("Test notes"));
  });
}
