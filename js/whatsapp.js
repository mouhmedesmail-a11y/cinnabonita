import { settingsErrors } from "./checkout.js";
import { sizeName } from "./catalog.js";

export async function loadSettings() {
  const res = await fetch("data/settings.json");
  if (!res.ok) throw new Error("Settings HTTP " + res.status);
  const settings = await res.json();
  const errors = settingsErrors(settings);
  if (errors.length) throw new Error(errors.join("\n"));
  return settings;
}

function getWhatsAppNumber(settings) {
  const number = String(settings?.whatsappNumber || settings?.whatsapp?.number || "").trim();
  return /^[1-9][0-9]{6,14}$/.test(number) ? number : "";
}

export function buildWhatsAppLink(settings, message, lang = "ar") {
  const number = getWhatsAppNumber(settings);
  if (!number) return "";
  const defaultMessage = settings.whatsapp?.defaultMessage;
  const greeting = typeof defaultMessage === "string" ? defaultMessage : defaultMessage?.[lang];
  const text = encodeURIComponent(message || greeting || "");
  return `https://wa.me/${number}${text ? `?text=${text}` : ""}`;
}

export function buildOrderMessage(lang, settings, lines, customer, pricing, { fulfillment, timingNote, catalog } = {}) {
  const brand = (settings.brandName && (settings.brandName[lang] || settings.brandName)) || "Cinnabonita";
  const currency = settings.currency ? settings.currency[lang] : "";
  const isAr = lang === "ar";
  const greet = isAr ? `مرحباً، طلب جديد من متجر ${brand}:` : `Hello, new order from ${brand}:`;

  const itemLines = lines.map((l) => {
    const name = (l.product.name && l.product.name[lang]) || l.productId;
    const localizedSize = sizeName(catalog, l.size, lang);
    const addonsText = l.addonObjs && l.addonObjs.length
      ? ` [+ ${l.addonObjs.map((a) => (a.name && a.name[lang]) || a.id).join(", ")}]`
      : "";
    const lineTotal = l.price * l.qty;
    return `• ${name} (${localizedSize})${addonsText} × ${l.qty} = ${lineTotal} ${currency}`;
  });

  const subtotal = pricing ? pricing.subtotal : lines.reduce((s, l) => s + l.price * l.qty, 0);
  const summaryLines = [
    `${isAr ? "المجموع الفرعي" : "Subtotal"}: ${subtotal} ${currency}`
  ];

  if (pricing && pricing.discount > 0) {
    summaryLines.push(`${isAr ? "الخصم" : "Discount"} (${pricing.promoCode}): -${pricing.discount} ${currency}`);
  }
  if (pricing) {
    const areaLabel = pricing.areaName ? ` (${pricing.areaName})` : "";
    const delivery = fulfillment?.method === "pickup" ? (isAr ? "طريقة الاستلام" : "Fulfillment") :
      (isAr ? "رسوم التوصيل" : "Delivery");
    summaryLines.push(`${delivery}${areaLabel}: ${pricing.deliveryFee} ${currency}`);
  }
  const grandTotal = pricing ? pricing.grandTotal : subtotal;
  summaryLines.push(`${isAr ? "الإجمالي النهائي" : "Grand Total"}: ${grandTotal} ${currency}`);

  const cust = [
    `${isAr ? "الاسم" : "Name"}: ${customer.name}`,
    `${isAr ? "الهاتف" : "Phone"}: ${customer.phone}`,
  ];
  if (customer.address) cust.push(`${isAr ? "العنوان" : "Address"}: ${customer.address}`);
  if (fulfillment?.method === "pickup" && fulfillment.address) {
    cust.push(`${isAr ? "عنوان الفرع" : "Pickup address"}: ${fulfillment.address}`);
  }
  if (customer.notes) {
    cust.push(`${isAr ? "ملاحظات إضافية" : "Notes"}: ${customer.notes}`);
  }

  return [
    greet,
    "--------------------------------",
    ...itemLines,
    "--------------------------------",
    ...summaryLines,
    ...(timingNote ? [timingNote] : []),
    "",
    isAr ? "بيانات العميل والتوصيل:" : "Customer & Delivery Info:",
    ...cust
  ].join("\n");
}
