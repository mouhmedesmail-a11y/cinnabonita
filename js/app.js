let currentLang = localStorage.getItem("lang") || "ar";
let settings = null;
let productsData = null;
let activeCategory = null;

function validateProducts(data) {
  const errors = [];
  if (!data || !Array.isArray(data.products)) {
    console.error("products.json: missing 'products' array");
    return false;
  }
  const sizes = Array.isArray(data.sizes) ? data.sizes : [];
  data.products.forEach((p) => {
    const id = p && p.id ? p.id : "(unknown)";
    if (!p.id) errors.push(`${id}: missing id`);
    if (!p.category) errors.push(`${id}: missing category`);
    if (!p.name || !p.name.ar || !p.name.en) errors.push(`${id}: missing bilingual name`);
    if (!p.description || !p.description.ar || !p.description.en) errors.push(`${id}: missing bilingual description`);
    if (!p.ingredients || !Array.isArray(p.ingredients.ar) || !Array.isArray(p.ingredients.en)) errors.push(`${id}: missing bilingual ingredients arrays`);
    if (!Array.isArray(p.images)) errors.push(`${id}: missing images array`);
    if (typeof p.available !== "boolean") errors.push(`${id}: 'available' must be boolean`);
    if (!p.prices || typeof p.prices !== "object") errors.push(`${id}: missing prices`);
    else {
      sizes.forEach((size) => {
  const v = p.prices[size.id];
  if (typeof v !== "number" || Number.isNaN(v)) errors.push(`${id}: price for '${size.id}' is not a number`);
      });
    }
  });
  errors.forEach((e) => console.error("Product validation:", e));
  return errors.length === 0;
}

function startingPrice(p) {
  const vals = Object.values(p.prices || {}).filter((v) => typeof v === "number" && v > 0);
  return vals.length ? Math.min(...vals) : null;
}

function renderMenu() {
  const container = document.getElementById("menu");
  if (!container || !productsData) return;
  const cats = [...new Set(productsData.products.map((p) => p.category))];
  if (!activeCategory || !cats.includes(activeCategory)) activeCategory = cats[0];
  const showTabs = cats.length > 1;

  let html = "";
  if (showTabs) {
    html += '<div class="category-tabs">';
    cats.forEach((c) => {
      html += `<button class="tab${c === activeCategory ? " active" : ""}" data-cat="${c}">${c}</button>`;
    });
    html += "</div>";
  }
  html += '<div class="product-grid">';
  productsData.products
    .filter((p) => p.category === activeCategory)
    .forEach((p) => {
      const name = (p.name && p.name[currentLang]) || "";
      const price = startingPrice(p);
      const currency = settings && settings.currency ? settings.currency[currentLang] : "";
      const priceText = price !== null ? `${price} ${currency}` : "";
      html += `
        <article class="product-card" data-id="${p.id}" style="cursor:pointer">
          <img loading="lazy" src="${(p.images && p.images[0]) || ""}" alt="${name}" />
          ${p.available === false ? `<span class="badge unavailable">${currentLang === "ar" ? "غير متوفر" : "Unavailable"}</span>` : ""}
          <h3>${name}</h3>
          ${priceText ? `<p class="price">${currentLang === "ar" ? "يبدأ من" : "Starting from"} ${priceText}</p>` : ""}
        </article>`;
    });
  html += "</div>";
  container.innerHTML = html;

}

let modalProduct = null;

function sizeLabel(id) {
  const def = (productsData.sizes || []).find((s) => s.id === id);
  return def && def.name ? def.name[currentLang] : id;
}

function openModal(productId) {
  const p = productsData.products.find((x) => x.id === productId);
  if (!p) return;
  modalProduct = p;
  const modal = document.getElementById("modal");
  modal.querySelector(".modal-gallery").innerHTML = (p.images || []).map((src) => `<img loading="lazy" src="${src}" alt="" />`).join("");
  modal.querySelector(".modal-name").textContent = p.name[currentLang] || "";
  modal.querySelector(".modal-desc").textContent = p.description[currentLang] || "";
  modal.querySelector(".modal-ingredients").innerHTML = (p.ingredients[currentLang] || []).map((i) => `<li>${i}</li>`).join("");
  modal.querySelector(".modal-qty input").value = 1;

  const sizesBox = modal.querySelector(".modal-sizes");
  const priceEl = modal.querySelector(".modal-price");
  const addBtn = modal.querySelector(".modal-add");
  const availableSizes = Object.keys(p.prices || {}).filter((s) => typeof p.prices[s] === "number" && p.prices[s] > 0);

  if (availableSizes.length === 0) {
    sizesBox.innerHTML = "";
    priceEl.textContent = currentLang === "ar" ? "السعر غير محدد" : "Price not set";
    addBtn.disabled = true;
  } else {
    addBtn.disabled = false;
    sizesBox.innerHTML = availableSizes
      .map((s, idx) => `<label><input type="radio" name="size" value="${s}" ${idx === 0 ? "checked" : ""} /> ${sizeLabel(s)}</label>`)
      .join(" ");
    const updatePrice = () => {
      const checked = modal.querySelector('input[name="size"]:checked');
      if (!checked) return;
      priceEl.textContent = `${p.prices[checked.value]} ${settings.currency[currentLang]}`;
    };
    sizesBox.querySelectorAll('input[name="size"]').forEach((r) => r.addEventListener("change", updatePrice));
    updatePrice();
  }
  modal.hidden = false;
  document.body.style.overflow = "hidden";
}

function closeModal() {
  const modal = document.getElementById("modal");
  modal.hidden = true;
  document.body.style.overflow = "";
  modalProduct = null;
}

function setupModal() {
  const modal = document.getElementById("modal");
  modal.querySelector(".modal-close").addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) closeModal(); });
  modal.querySelector(".modal-add").addEventListener("click", () => {
  if (!modalProduct) return;
  const checked = modal.querySelector('input[name="size"]:checked');
  if (!checked) return;
  const qty = Math.min(20, Math.max(1, parseInt(modal.querySelector(".modal-qty input").value, 10) || 1));
  addToCart(modalProduct.id, checked.value, qty);
  closeModal();
});
}
function showError(msg) {
  const el = document.getElementById("error");
  if (el) {
    el.textContent = msg;
    el.hidden = false;
  }
}


function setLang(lang) {
  currentLang = lang;
  localStorage.setItem("lang", lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  document.body.setAttribute("lang", lang);
  applyI18n(lang);
  const btn = document.querySelector(".lang-switch");
  if (btn) btn.textContent = i18n[lang]["lang.switch"];
  renderMenu();
  if (typeof renderCartDrawer === "function") renderCartDrawer();
}

async function init() {
  try {
    settings = await loadSettings();
  window.settings = settings;
  } catch (e) {
    console.error(e);
    showError(currentLang === "ar" ? "فشل تحميل الإعدادات" : "Failed to load settings");
    return;
  }
  const logo = document.querySelector(".logo");
  if (logo) logo.src = settings.logo;
  try {
    const pres = await fetch("data/products.json");
    if (!pres.ok) throw new Error("HTTP " + pres.status);
    productsData = await pres.json();
    window.productsData = productsData;
    validateProducts(productsData);
  } catch (e) {
    console.error("products.json load error:", e);
    const menu = document.getElementById("menu");
    const msg = currentLang === "ar" ? "فشل تحميل المنتجات" : "Failed to load products";
    if (menu) menu.innerHTML = `<p class="error">${msg}</p>`;
    showError(msg);
    const errBox = document.getElementById("error");
    if (errBox && !errBox.querySelector(".retry-btn")) {
      const retry = document.createElement("button");
      retry.className = "btn retry-btn";
      retry.textContent = currentLang === "ar" ? "إعادة المحاولة" : "Retry";
      retry.addEventListener("click", () => { errBox.hidden = true; init(); });
      errBox.appendChild(retry);
    }
    return;
  }
    setupModal();

  const cartBtn = document.querySelector(".cart-btn");
  if (cartBtn) cartBtn.addEventListener("click", (e) => { e.stopPropagation(); openCart(); });

  const menuContainer = document.getElementById("menu");
  if (menuContainer) {
    menuContainer.addEventListener("click", (e) => {
      const card = e.target.closest(".product-card");
      if (card) openModal(card.getAttribute("data-id"));
    });
  }

  setLang(currentLang);
  if (typeof updateCartBadge === "function") updateCartBadge();
  const clearBtn = document.getElementById("clear-cart");
  if (clearBtn) clearBtn.addEventListener("click", clearCart);
  const form = document.getElementById("checkout-form");
  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const customer = {
        name: (fd.get("name") || "").trim(),
        phone: (fd.get("phone") || "").trim(),
        address: (fd.get("address") || "").trim(),
        notes: (fd.get("notes") || "").trim(),
      };
      let ok = true;
      form.querySelectorAll(".err").forEach((el) => (el.textContent = ""));
      if (!customer.name) { form.querySelector('[data-err="name"]').textContent = currentLang === "ar" ? "مطلوب" : "Required"; ok = false; }
      if (!customer.phone) { form.querySelector('[data-err="phone"]').textContent = currentLang === "ar" ? "مطلوب" : "Required"; ok = false; }
      if (!customer.address) { form.querySelector('[data-err="address"]').textContent = currentLang === "ar" ? "مطلوب" : "Required"; ok = false; }
      if (!ok) return;
      const lines = getCartLines(window.productsData);
      const msg = buildOrderMessage(currentLang, window.settings, lines, customer);
      const url = `https://wa.me/${window.settings.whatsappNumber}?text=${encodeURIComponent(msg)}`;
      window.open(url, "_blank");
    });
  }
}

document.addEventListener("click", (e) => {
  if (e.target.closest(".lang-switch")) setLang(currentLang === "ar" ? "en" : "ar");
  if (e.target.closest(".cart-btn")) openCart();
});

document.addEventListener("DOMContentLoaded", init);

window.validateProducts = validateProducts;
