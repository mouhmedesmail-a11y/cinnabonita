import { bilingual, validId, validImage, validMoney } from "./catalog.js";

const cairoHour = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo", hour: "numeric", hourCycle: "h23",
});

export function publicSiteUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
    if (!url.pathname.endsWith("/")) url.pathname += "/";
    return url;
  } catch {
    return null;
  }
}

export function settingsErrors(settings, imageExists = () => true) {
  const errors = [];
  if (!bilingual(settings?.brandName)) errors.push("settings.brandName: Arabic and English are required");
  if (!bilingual(settings?.currency)) errors.push("settings.currency: Arabic and English are required");
  if (!/^[1-9][0-9]{6,14}$/.test(settings?.whatsappNumber || settings?.whatsapp?.number || "")) {
    errors.push("settings.whatsappNumber: enter an international number without +");
  }
  if (!validImage(settings?.logo) || !imageExists(settings.logo)) errors.push("settings.logo: missing or invalid image");
  const { openHour, closeHour } = settings?.storeHours || {};
  if (!Number.isInteger(openHour) || openHour < 0 || openHour > 23 ||
    !Number.isInteger(closeHour) || closeHour < 0 || closeHour > 24 || openHour === closeHour) {
    errors.push("settings.storeHours: invalid opening or closing hour");
  }
  if (!["defer", "block"].includes(settings?.afterHours ?? "defer")) errors.push("settings.afterHours: select defer or block");
  if (settings?.publicUrl && !publicSiteUrl(settings.publicUrl)) errors.push("settings.publicUrl: enter an HTTPS site URL");
  if (settings?.pickup && typeof settings.pickup.enabled !== "boolean") errors.push("settings.pickup.enabled: expected a boolean");
  if (settings?.pickup?.enabled && !bilingual(settings.pickup.address)) errors.push("settings.pickup.address: Arabic and English are required when pickup is enabled");
  const ids = new Set();
  if (!Array.isArray(settings?.deliveryAreas)) errors.push("settings.deliveryAreas: expected an array");
  else for (const area of settings.deliveryAreas) {
    if (!validId(area?.id) || ids.has(area.id) || !bilingual(area.name) || !validMoney(area.fee)) {
      errors.push(`settings.deliveryAreas.${area?.id ?? "unknown"}: invalid or duplicate area`);
    }
    ids.add(area?.id);
  }
  if (!settings?.pickup?.enabled && (!Array.isArray(settings?.deliveryAreas) ||
    !settings.deliveryAreas.some((area) => validId(area?.id) && area.id !== "pickup"))) {
    errors.push("settings.deliveryAreas: configure at least one delivery area when pickup is disabled");
  }
  for (const [code, promo] of Object.entries(settings?.promoCodes || {})) {
    if (!code || !["fixed", "percent"].includes(promo?.type) || !validMoney(promo.value) ||
      (promo.type === "percent" && promo.value > 100)) errors.push(`settings.promoCodes.${code}: invalid discount`);
  }
  return errors;
}

export function getOrderTiming(settings, now = new Date()) {
  const hour = Number(cairoHour.format(now));
  const { openHour, closeHour } = settings.storeHours;
  const overnight = closeHour < openHour;
  const open = overnight ? hour >= openHour || hour < closeHour : hour >= openHour && hour < closeHour;
  const next = open ? null : { day: !overnight && hour >= closeHour ? "tomorrow" : "today", hour: openHour };
  return { open, allowed: open || settings.afterHours !== "block", next };
}

export function getFulfillment(settings, method, areaId, lang = "en") {
  if (method === "pickup" && settings.pickup?.enabled) {
    return { method, fee: 0, name: lang === "ar" ? "استلام من الفرع" : "Store Pickup",
      address: settings.pickup.address?.[lang] || "", instructions: settings.pickup.instructions?.[lang] || "" };
  }
  const area = method === "delivery" && settings.deliveryAreas?.find(({ id }) => id === areaId && id !== "pickup");
  return area ? { method, fee: area.fee, name: area.name[lang] } : null;
}

function normalizePhone(value) {
  return value.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\s()\u061c\u200e\u200f-]/g, "");
}

export function validateCheckout(fields, fulfillment) {
  const customer = {
    name: (fields.name || "").trim(), phone: normalizePhone(fields.phone || ""),
    address: fulfillment?.method === "delivery" ? (fields.address || "").trim() : "",
    notes: (fields.notes || "").trim(),
  };
  const errors = {};
  if (!fulfillment) errors.fulfillment = "validation.fulfillment";
  if (!customer.name) errors.name = "validation.required";
  if (!fields.phone?.trim()) errors.phone = "validation.required";
  else if (!/^\+?[0-9]{7,15}$/.test(customer.phone)) errors.phone = "validation.phone";
  if (fulfillment?.method === "delivery" && !customer.address) errors.address = "validation.required";
  return { customer, errors };
}
