async function loadSettings() {
  const res = await fetch("data/settings.json");
  return res.json();
}

function buildWhatsAppLink(settings, message) {
  const number = settings.whatsapp.number;
  const text = encodeURIComponent(message || settings.whatsapp.defaultMessage);
  return `https://wa.me/${number}?text=${text}`;
}

function buildOrderMessage(lang, settings, lines, customer) {
  const brand = (settings.brandName && (settings.brandName[lang] || settings.brandName)) || "Cinnabonita";
  const currency = settings.currency ? settings.currency[lang] : "";
  const greet = lang === "ar" ? `مرحبا، طلب جديد من ${brand}` : `Hello, new order from ${brand}`;
  const itemLines = lines.map((l) => {
    const name = (l.product.name && l.product.name[lang]) || l.productId;
    const lineTotal = l.price * l.qty;
    return lang === "ar"
      ? `- ${name} (${l.size}) x${l.qty} = ${lineTotal} ${currency}`
      : `- ${name} (${l.size}) x${l.qty} = ${lineTotal} ${currency}`;
  });
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const totalLine = lang === "ar" ? `المجموع: ${total} ${currency}` : `Total: ${total} ${currency}`;
  const cust = [
    `${lang === "ar" ? "الاسم" : "Name"}: ${customer.name}`,
    `${lang === "ar" ? "الهاتف" : "Phone"}: ${customer.phone}`,
    `${lang === "ar" ? "العنوان" : "Address"}: ${customer.address}`,
  ];
  if (customer.notes) cust.push(`${lang === "ar" ? "ملاحظات" : "Notes"}: ${customer.notes}`);
  return [greet, ...itemLines, totalLine, ...cust].join("\n");
}

window.buildOrderMessage = buildOrderMessage;
