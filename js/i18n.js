const i18n = {
  ar: {
    "site.title": "سينابونيتا",
    "nav.cart": "السلة",
    "lang.switch": "English",
    "footer.text": "© 2026 سينابونيتا. جميع الحقوق محفوظة.",
    "form.name": "الاسم",
    "form.phone": "الهاتف",
    "form.address": "العنوان",
    "form.notes": "ملاحظات",
    "form.submit": "إرسال الطلب",
    "hero.title": "أفضل رولات القرفة",
    "qty.label": "الكمية",
    "cart.add": "أضف للسلة",
  },
  en: {
    "site.title": "Cinnabonita",
    "nav.cart": "Cart",
    "lang.switch": "العربية",
    "footer.text": "© 2026 Cinnabonita. All rights reserved.",
    "form.name": "Name",
    "form.phone": "Phone",
    "form.address": "Address",
    "form.notes": "Notes",
    "form.submit": "Place order",
    "hero.title": "The Best Cinnamon Rolls",
    "hero.subtitle": "Fresh, warm, delicious",
    "qty.label": "Quantity",
    "cart.add": "Add to cart"
  }
};

function applyI18n(lang) {
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (i18n[lang] && i18n[lang][key] !== undefined) {
      el.textContent = i18n[lang][key];
    }
  });
}

window.i18n = i18n;
window.applyI18n = applyI18n;
