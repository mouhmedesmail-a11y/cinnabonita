let currentLang = "ar";
try {
  if (localStorage.getItem("lang") === "en") currentLang = "en";
} catch {
  // Use the default language if the browser disables storage.
}
let settings = null;
let productsData = null;
let activeCategory = "all";
let modalProduct = null;
let modalInitialized = false;
let toastTimer = null;
const cairoHour = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  hour: "numeric",
  hourCycle: "h23",
});

function validateProducts(data) {
  const errors = [];
  if (!data || !Array.isArray(data.products)) {
    console.error("products.json: missing 'products' array");
    return false;
  }
  const sizes = Array.isArray(data.sizes) ? data.sizes : [];
  data.products.forEach((p) => {
    if (!p || typeof p !== "object") {
      errors.push("Expected a product object");
      return;
    }
    const id = p && p.id ? p.id : "(unknown)";
    if (!p.id) errors.push(`${id}: missing id`);
    if (!p.category) errors.push(`${id}: missing category`);
    if (!p.name || !p.name.ar || !p.name.en) errors.push(`${id}: missing bilingual name`);
    if (!p.description || !p.description.ar || !p.description.en) errors.push(`${id}: missing bilingual description`);
    if (!p.ingredients || !Array.isArray(p.ingredients.ar) || !Array.isArray(p.ingredients.en)) errors.push(`${id}: missing bilingual ingredients arrays`);
    if (!Array.isArray(p.images) || !p.images.length || p.images.some((src) => typeof src !== "string" || !src)) {
      errors.push(`${id}: missing product image`);
    }
    if (typeof p.available !== "boolean") errors.push(`${id}: 'available' must be boolean`);
    if (!p.prices || typeof p.prices !== "object") errors.push(`${id}: missing prices`);
    else {
      sizes.forEach((size) => {
        const sizeId = typeof size === "object" ? size.id : size;
        const v = p.prices[sizeId];
        if (!Number.isFinite(v) || v < 0) errors.push(`${id}: invalid price for '${sizeId}'`);
      });
    }
  });
  if (data.addons && (!Array.isArray(data.addons) || data.addons.some((addon) =>
    typeof addon?.id !== "string" || !Number.isFinite(addon.price) || addon.price < 0
  ))) {
    errors.push("Invalid add-ons");
  }
  errors.forEach((e) => console.error("Product validation:", e));
  return errors.length === 0;
}

function sizeLabel(id) {
  if (productsData && Array.isArray(productsData.sizes)) {
    const def = productsData.sizes.find((s) => (typeof s === "object" ? s.id === id : s === id));
    if (def && typeof def === "object" && def.name && def.name[currentLang]) {
      return def.name[currentLang];
    }
  }
  if (window.t) {
    const trans = window.t(`size.${id}`, currentLang);
    if (trans && trans !== `size.${id}`) return trans;
  }
  if (id === "medium") return currentLang === "ar" ? "وسط" : "Medium";
  if (id === "large") return currentLang === "ar" ? "كبير" : "Large";
  return id;
}

function startingPrice(p) {
  const vals = Object.values(p.prices || {}).filter((v) => typeof v === "number" && v > 0);
  return vals.length ? Math.min(...vals) : null;
}

function escapeHtml(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value ?? "").replace(/[&<>"']/g, (character) => entities[character]);
}

function showToast(msg) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = msg;
  toast.hidden = false;
  toast.classList.add("show");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove("show");
    toast.hidden = true;
  }, 2400);
}

function updateStoreStatus() {
  const statusEl = document.getElementById("store-status");
  if (!statusEl || !settings || !settings.storeHours) return;
  const hour = Number(cairoHour.format(new Date()));
  const { openHour, closeHour } = settings.storeHours;
  const isOpen = closeHour < openHour ? hour >= openHour || hour < closeHour : hour >= openHour && hour < closeHour;
  const label = t(isOpen ? "status.open" : "status.closed", currentLang);
  if (statusEl.textContent !== label) {
    statusEl.className = `store-status ${isOpen ? "is-open" : "is-closed"}`;
    const dot = document.createElement("span");
    dot.className = "status-dot";
    dot.setAttribute("aria-hidden", "true");
    statusEl.replaceChildren(dot, label);
  }
}

function populateDeliveryAreas() {
  const select = document.getElementById("f-area");
  if (!select || !settings || !Array.isArray(settings.deliveryAreas)) return;
  const prevValue = select.value;
  const currency = settings.currency ? settings.currency[currentLang] : "";
  select.innerHTML = settings.deliveryAreas
    .map((area) => {
      const name = (area.name && area.name[currentLang]) || area.id;
      const feeText = area.fee > 0 ? ` (+${area.fee} ${currency})` : "";
      return `<option value="${escapeHtml(area.id)}">${escapeHtml(name + feeText)}</option>`;
    })
    .join("");
  if (prevValue && settings.deliveryAreas.some((a) => a.id === prevValue)) {
    select.value = prevValue;
  }
}

function renderReviews() {
  const container = document.getElementById("reviews");
  if (!container) return;
  const isAr = currentLang === "ar";
  const title = window.t ? window.t("reviews.title", currentLang) : (isAr ? "آراء عملائنا" : "Customer Reviews");
  const reviews = [
    {
      name: isAr ? "سارة محمود" : "Sara Mahmoud",
      text: isAr
        ? "أفضل سينابون جربته في مصر! العجينة طرية جداً وصوص الكراميل واللوتس غني وطعمه لا يقاوم."
        : "Hands down the best cinnamon rolls in town! The dough is super soft and the caramel & Lotus sauces are rich and irresistible.",
      stars: 5
    },
    {
      name: isAr ? "أحمد طارق" : "Ahmed Tarek",
      text: isAr
        ? "طلبت بوكس العيلة ووصلني ساخن والتغليف فخم جداً كأنه هدية ملكية. تجربة ممتازة!"
        : "Ordered the Family Box and it arrived warm in luxurious packaging like a royal gift. Exceptional experience!",
      stars: 5
    },
    {
      name: isAr ? "نورهان عادل" : "Nourhan Adel",
      text: isAr
        ? "إضافة صوص الشوكولاتة البلجيكية والمكسرات كانت رائعة، والتعامل عبر واتساب سريع ومحترف."
        : "The extra Belgian chocolate and pecans were amazing, and ordering via WhatsApp was quick and seamless.",
      stars: 5
    }
  ];

  container.innerHTML = `
    <h2 class="section-title">${title}</h2>
    <div class="reviews-grid">
      ${reviews.map((r) => `
        <article class="review-card">
          <div class="review-stars" aria-label="5 stars">${"★".repeat(r.stars)}</div>
          <p class="review-text">"${r.text}"</p>
          <div class="review-author">— ${r.name}</div>
        </article>
      `).join("")}
    </div>`;
}

function renderMenu() {
  const container = document.getElementById("menu");
  if (!container || !productsData) return;

  const definedCats = Array.isArray(productsData.categories) ? productsData.categories : [];
  const productCats = [...new Set(productsData.products.map((p) => p.category))];
  const tabs = definedCats.length > 0
    ? definedCats
    : productCats.map((c) => ({ id: c, name: { ar: c, en: c } }));

  if (!activeCategory || !tabs.some((tObj) => tObj.id === activeCategory)) {
    activeCategory = tabs[0] ? tabs[0].id : "all";
  }
  const showTabs = tabs.length > 1;

  let html = "";
  if (showTabs) {
    html += '<div class="category-tabs">';
    tabs.forEach((cat) => {
      const catLabel = (cat.name && cat.name[currentLang]) || cat.id;
      html += `<button type="button" class="tab${cat.id === activeCategory ? " active" : ""}" data-cat="${escapeHtml(cat.id)}" aria-pressed="${cat.id === activeCategory}">${escapeHtml(catLabel)}</button>`;
    });
    html += "</div>";
  }

  html += '<div class="product-grid">';
  productsData.products
    .filter((p) => activeCategory === "all" || p.category === activeCategory)
    .forEach((p) => {
      const name = (p.name && p.name[currentLang]) || "";
      const price = startingPrice(p);
      const currency = settings && settings.currency ? settings.currency[currentLang] : "";
      const startPrefix = window.t ? window.t("starting.from", currentLang) : (currentLang === "ar" ? "يبدأ من" : "Starting from");
      const priceText = price !== null ? `${startPrefix} ${price} ${currency}` : "";
      const unavailText = window.t ? window.t("cart.unavailable", currentLang) : (currentLang === "ar" ? "غير متوفر" : "Unavailable");
      const bestText = window.t ? window.t("badge.bestseller", currentLang) : (currentLang === "ar" ? "★ الأكثر مبيعاً" : "★ Bestseller");
      const quickAddText = window.t ? window.t("cart.quick_add", currentLang) : (currentLang === "ar" ? "+ أضف" : "+ Quick Add");

      let badgeHtml = "";
      if (p.available === false) {
        badgeHtml = `<span class="badge unavailable">${unavailText}</span>`;
      } else if (p.bestseller) {
        badgeHtml = `<span class="badge bestseller">${bestText}</span>`;
      }

      const quickAddBtn = p.available !== false && price !== null
        ? `<button type="button" class="btn quick-add-btn" data-quick-add="${escapeHtml(p.id)}" aria-label="${quickAddText} ${escapeHtml(name)}">${quickAddText}</button>`
        : "";

      html += `
        <article class="product-card" data-id="${escapeHtml(p.id)}">
          <div class="card-img-wrap">
            <img loading="lazy" src="${escapeHtml(p.images[0])}" alt="" />
            ${badgeHtml}
          </div>
          <div class="card-content">
            <h3><button type="button" class="product-details" aria-haspopup="dialog" aria-controls="modal">${escapeHtml(name)}</button></h3>
            <div class="card-footer-row">
              ${priceText ? `<p class="price">${escapeHtml(priceText)}</p>` : ""}
              ${quickAddBtn}
            </div>
          </div>
        </article>`;
    });
  html += "</div>";
  container.innerHTML = html;

  if (showTabs) {
    container.querySelectorAll(".tab").forEach((tabBtn) => {
      tabBtn.addEventListener("click", () => {
        activeCategory = tabBtn.getAttribute("data-cat");
        renderMenu();
        container.querySelector(".tab.active")?.focus({ preventScroll: true });
      });
    });
  }
}

function openModal(productId, opener) {
  const p = productsData.products.find((x) => x.id === productId);
  if (!p) return;
  modalProduct = p;
  const modal = document.getElementById("modal");
  modal.querySelector(".modal-gallery").innerHTML = p.images.map((src) => `<img loading="lazy" src="${escapeHtml(src)}" alt="" />`).join("");
  modal.querySelector(".modal-name").textContent = p.name[currentLang] || "";
  modal.querySelector(".modal-desc").textContent = p.description[currentLang] || "";
  modal.querySelector(".modal-ingredients").innerHTML = p.ingredients[currentLang].map((i) => `<li>${escapeHtml(i)}</li>`).join("");

  const qtyInput = modal.querySelector(".modal-qty input");
  qtyInput.value = 1;

  const sizesBox = modal.querySelector(".modal-sizes");
  const addonsBox = document.getElementById("modal-addons");
  const priceEl = modal.querySelector(".modal-price");
  const addBtn = modal.querySelector(".modal-add");
  const availableSizes = Object.keys(p.prices || {}).filter((s) => typeof p.prices[s] === "number" && p.prices[s] > 0);
  const currency = settings && settings.currency ? settings.currency[currentLang] : "";

  if (p.available === false) {
    sizesBox.innerHTML = "";
    if (addonsBox) addonsBox.innerHTML = "";
    priceEl.textContent = window.t ? window.t("cart.unavailable", currentLang) : "غير متوفر حالياً";
    addBtn.disabled = true;
    addBtn.textContent = window.t ? window.t("cart.unavailable", currentLang) : "غير متوفر حالياً";
  } else if (availableSizes.length === 0) {
    sizesBox.innerHTML = "";
    if (addonsBox) addonsBox.innerHTML = "";
    priceEl.textContent = window.t ? window.t("price.not.set", currentLang) : "السعر غير محدد";
    addBtn.disabled = true;
  } else {
    addBtn.disabled = false;
    addBtn.textContent = window.t ? window.t("cart.add", currentLang) : (currentLang === "ar" ? "أضف للسلة" : "Add to cart");
    sizesBox.innerHTML = availableSizes
      .map((s, idx) => `<label class="size-radio-label"><input type="radio" name="size" value="${escapeHtml(s)}" ${idx === 0 ? "checked" : ""} /> <span>${escapeHtml(sizeLabel(s))}</span></label>`)
      .join(" ");

    if (addonsBox && Array.isArray(productsData.addons) && productsData.addons.length > 0) {
      const addonsTitle = window.t ? window.t("addons.title", currentLang) : "Extra Toppings";
      addonsBox.innerHTML = `
        <div class="addons-title">${addonsTitle}</div>
        <div class="addons-list">
          ${productsData.addons.map((a) => `
            <label class="addon-checkbox-label">
              <input type="checkbox" name="addon" value="${escapeHtml(a.id)}" data-price="${escapeHtml(a.price)}" />
              <span>${escapeHtml(a.name?.[currentLang] || a.id)}</span>
              <span class="addon-price">+${escapeHtml(a.price)} ${escapeHtml(currency)}</span>
            </label>
          `).join("")}
        </div>`;
    } else if (addonsBox) {
      addonsBox.innerHTML = "";
    }

    const updatePrice = () => {
      const checked = modal.querySelector('input[name="size"]:checked');
      if (!checked) return;
      const basePrice = p.prices[checked.value] || 0;
      let addonsSum = 0;
      if (addonsBox) {
        addonsBox.querySelectorAll('input[name="addon"]:checked').forEach((cb) => {
          addonsSum += Number(cb.getAttribute("data-price")) || 0;
        });
      }
      const unitPrice = basePrice + addonsSum;
      const qty = Math.min(20, Math.max(1, parseInt(qtyInput.value, 10) || 1));
      priceEl.textContent = `${unitPrice * qty} ${currency} (${unitPrice} ${currency} / ${sizeLabel(checked.value)})`;
    };

    sizesBox.querySelectorAll('input[name="size"]').forEach((r) => r.addEventListener("change", updatePrice));
    if (addonsBox) {
      addonsBox.querySelectorAll('input[name="addon"]').forEach((cb) => cb.addEventListener("change", updatePrice));
    }
    qtyInput.oninput = updatePrice;
    updatePrice();
  }
  modal.hidden = false;
  modal.querySelector(".modal-content").scrollTop = 0;
  document.body.style.overflow = "hidden";
  activateStoreDialog(modal, opener, closeModal);
}

function closeModal() {
  const modal = document.getElementById("modal");
  if (!modal || modal.hidden) return null;
  modal.hidden = true;
  document.body.style.overflow = "";
  modalProduct = null;
  return deactivateStoreDialog(modal);
}

function setupModal() {
  if (modalInitialized) return;
  modalInitialized = true;

  const modal = document.getElementById("modal");
  const closeBtn = modal.querySelector(".modal-close");
  if (closeBtn) closeBtn.addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });
  const addBtn = modal.querySelector(".modal-add");
  if (addBtn) {
    addBtn.addEventListener("click", () => {
      if (!modalProduct || modalProduct.available === false) return;
      const checked = modal.querySelector('input[name="size"]:checked');
      if (!checked) return;
      const qty = Math.min(20, Math.max(1, parseInt(modal.querySelector(".modal-qty input").value, 10) || 1));
      const selectedAddons = [...modal.querySelectorAll('input[name="addon"]:checked')].map((cb) => cb.value);
      addToCart(modalProduct.id, checked.value, qty, selectedAddons);
      openCart(closeModal());
    });
  }
}

function showError(key) {
  const message = document.getElementById("error-message");
  message.dataset.i18n = key;
  message.textContent = t(key, currentLang);
  document.getElementById("error").hidden = false;
}

function setLang(lang) {
  currentLang = lang;
  try {
    localStorage.setItem("lang", lang);
  } catch {
    // The selected language still applies to the current visit.
  }
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  document.body.setAttribute("lang", lang);
  document.title = lang === "ar" ? `Cinnabonita - ${t("site.title", lang)}` : t("site.title", lang);
  applyI18n(lang);
  updateStoreStatus();
  updateWhatsAppButton();
  populateDeliveryAreas();
  renderMenu();
  renderReviews();
  if (typeof renderCartDrawer === "function") renderCartDrawer();
  if (typeof updateCartBadge === "function") updateCartBadge();
}

function updateWhatsAppButton() {
  if (!settings) return;
  const link = document.getElementById("wa-float");
  link.href = buildWhatsAppLink(settings);
  link.hidden = false;
}

async function init() {
  const errorBox = document.getElementById("error");
  const retry = errorBox.querySelector(".retry-btn");
  retry.disabled = true;
  try {
    settings = await loadSettings();
    window.settings = settings;
  } catch (e) {
    console.error("settings load error:", e);
    showError("error.settings");
    retry.disabled = false;
    return;
  }

  const logo = document.querySelector(".logo");
  if (logo && settings.logo) logo.src = settings.logo;

  updateStoreStatus();
  updateWhatsAppButton();

  try {
    const pres = await fetch("data/products.json");
    if (!pres.ok) throw new Error("HTTP " + pres.status);
    const catalog = await pres.json();
    if (!validateProducts(catalog)) throw new Error("Invalid product data");
    productsData = catalog;
    window.productsData = productsData;
  } catch (e) {
    console.error("products.json load error:", e);
    showError("error.products");
    retry.disabled = false;
    return;
  }
  const fromRetry = !errorBox.hidden;
  errorBox.hidden = true;

  setupModal();
  setInterval(updateStoreStatus, 30_000);
  window.addEventListener("focus", updateStoreStatus);

  const cartBtn = document.querySelector(".cart-btn");
  if (cartBtn) {
    cartBtn.disabled = false;
    cartBtn.addEventListener("click", () => openCart(cartBtn));
  }

  const heroMolten = document.getElementById("hero-molten");
  const moltenCursor = document.getElementById("molten-cursor");
  if (heroMolten && moltenCursor) {
    heroMolten.addEventListener("mousemove", (e) => {
      const rect = heroMolten.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      moltenCursor.style.opacity = "1";
      moltenCursor.style.transform = `translate(${x}px, ${y}px)`;
    });
    heroMolten.addEventListener("mouseleave", () => {
      moltenCursor.style.opacity = "0";
    });
    heroMolten.addEventListener("touchmove", (e) => {
      if (e.touches && e.touches[0]) {
        const rect = heroMolten.getBoundingClientRect();
        const x = e.touches[0].clientX - rect.left;
        const y = e.touches[0].clientY - rect.top;
        moltenCursor.style.opacity = "1";
        moltenCursor.style.transform = `translate(${x}px, ${y}px)`;
      }
    }, { passive: true });
  }

  const menuContainer = document.getElementById("menu");
  if (menuContainer) {
    menuContainer.addEventListener("click", (e) => {
      const quickBtn = e.target.closest(".quick-add-btn");
      if (quickBtn) {
        e.stopPropagation();
        const id = quickBtn.getAttribute("data-quick-add");
        const prod = productsData.products.find((x) => x.id === id);
        if (prod && prod.available !== false) {
          const firstSize = Object.keys(prod.prices || {}).find((s) => typeof prod.prices[s] === "number" && prod.prices[s] > 0);
          if (firstSize) {
            addToCart(prod.id, firstSize, 1, []);
            showToast(window.t ? window.t("toast.added", currentLang) : "✓ Added");
          }
        }
        return;
      }
      const card = e.target.closest(".product-card");
      if (card) openModal(card.dataset.id, card.querySelector(".product-details"));
    });
  }

  const areaSelect = document.getElementById("f-area");
  if (areaSelect) {
    areaSelect.addEventListener("change", () => {
      if (typeof renderCartDrawer === "function") renderCartDrawer();
    });
  }

  const promoBtn = document.getElementById("apply-promo-btn");
  if (promoBtn) {
    promoBtn.addEventListener("click", () => {
      const input = document.getElementById("promo-input");
      const msgEl = document.getElementById("promo-msg");
      const rawCode = (input ? input.value : "").trim().toUpperCase();
      if (!settings.promoCodes || !Object.hasOwn(settings.promoCodes, rawCode)) {
        window.activePromoCode = null;
        if (msgEl) {
          msgEl.className = "promo-msg err";
          msgEl.textContent = window.t ? window.t("cart.promo_invalid", currentLang) : "Invalid code";
        }
      } else {
        window.activePromoCode = rawCode;
        if (msgEl) {
          msgEl.className = "promo-msg success";
          msgEl.textContent = window.t ? window.t("cart.promo_applied", currentLang) : "Applied";
        }
      }
      if (typeof renderCartDrawer === "function") renderCartDrawer();
    });
  }

  setLang(currentLang);
  if (fromRetry) menuContainer?.querySelector("button")?.focus();

  const form = document.getElementById("checkout-form");
  if (form) {
    form.addEventListener("input", ({ target }) => {
      if (!target.hasAttribute("aria-invalid")) return;
      target.removeAttribute("aria-invalid");
      target.setCustomValidity("");
      const error = document.getElementById(target.getAttribute("aria-describedby"));
      delete error.dataset.i18n;
      error.textContent = "";
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const lines = getCartLines(window.productsData);
      const generalErr = document.getElementById("form-general-err");
      if (generalErr) generalErr.textContent = "";

      if (lines.length === 0) {
        if (generalErr) {
          generalErr.textContent = window.t ? window.t("validation.empty_cart", currentLang) : "السلة فارغة!";
        }
        return;
      }

      const fd = new FormData(form);
      const customer = {
        name: (fd.get("name") || "").trim(),
        phone: normalizePhone(fd.get("phone") || ""),
        address: (fd.get("address") || "").trim(),
        notes: (fd.get("notes") || "").trim(),
      };

      const errors = {
        name: customer.name ? "" : "validation.required",
        phone: !fd.get("phone")?.trim() ? "validation.required" :
          /^\+?[0-9]{7,15}$/.test(customer.phone) ? "" : "validation.phone",
        address: customer.address ? "" : "validation.required",
      };
      let firstInvalid = null;
      Object.entries(errors).forEach(([name, key]) => {
        const input = form.elements.namedItem(name);
        const error = form.querySelector(`[data-err="${name}"]`);
        error.textContent = key ? t(key, currentLang) : "";
        input.setCustomValidity(error.textContent);
        if (key) {
          error.dataset.i18n = key;
          input.setAttribute("aria-invalid", "true");
          firstInvalid ||= input;
        } else {
          delete error.dataset.i18n;
          input.removeAttribute("aria-invalid");
        }
      });
      if (firstInvalid) {
        firstInvalid.focus();
        return;
      }

      const pricing = getCartPricing(productsData, settings);
      const msg = buildOrderMessage(currentLang, settings, lines, customer, pricing);
      window.open(buildWhatsAppLink(settings, msg), "_blank", "noopener");
    });
  }
}

function normalizePhone(value) {
  return value
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\s()\u061c\u200e\u200f-]/g, "");
}

document.addEventListener("DOMContentLoaded", () => {
  document.querySelector(".cart-btn").disabled = true;
  document.querySelector(".lang-switch").addEventListener("click", () => {
    setLang(currentLang === "ar" ? "en" : "ar");
  });
  document.querySelector(".retry-btn").addEventListener("click", init);
  setLang(currentLang);
  init();
});

window.validateProducts = validateProducts;
window.sizeLabel = sizeLabel;
window.setLang = setLang;
window.showToast = showToast;
