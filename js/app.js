import { loadCatalog, productAddons, productSizes, sizeName } from "./catalog.js";
import { getOrderTiming, validateCheckout } from "./checkout.js";
import { priceSelection } from "./pricing.js";
import { addToCart, configureCart, currentFulfillment, getCartLines, getCartPricing, openCart, renderCartDrawer, setPromoCode, updateCartBadge } from "./cart.js";
import { activateStoreDialog, deactivateStoreDialog } from "./dialog.js";
import { applyI18n, t } from "./i18n.js";
import { escapeHtml } from "./ui.js";
import { buildOrderMessage, buildWhatsAppLink, loadSettings } from "./whatsapp.js";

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
function startingPrice(product) {
  const prices = productSizes(product).map((id) => product.prices[id]);
  return prices.length ? Math.min(...prices) : null;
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
  const timing = getOrderTiming(settings);
  const label = t(timing.open ? "status.open" : "status.closed", currentLang);
  if (statusEl.textContent !== label) {
    statusEl.className = `store-status ${timing.open ? "is-open" : "is-closed"}`;
    const dot = document.createElement("span");
    dot.className = "status-dot";
    dot.setAttribute("aria-hidden", "true");
    statusEl.replaceChildren(dot, label);
  }
  const notice = document.getElementById("checkout-timing");
  const text = timingMessage(timing);
  if (notice.textContent !== text) notice.textContent = text;
  notice.hidden = !text;
  document.querySelector(".btn-submit").disabled = !timing.allowed;
}

function timingMessage(timing) {
  if (timing.open) return "";
  const time = new Intl.DateTimeFormat(currentLang, { hour: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(2026, 0, 1, timing.next.hour)));
  return t(timing.allowed ? "checkout.defer" : "checkout.block", currentLang)
    .replace("{day}", t(`checkout.${timing.next.day}`, currentLang)).replace("{time}", time);
}

function populateDeliveryAreas() {
  if (!settings) return;
  const select = document.getElementById("f-area");
  const previous = select.value;
  const countryCurrency = settings.currency[currentLang];
  select.replaceChildren(new Option(t("cart.area.choose", currentLang), ""));
  for (const area of settings.deliveryAreas) {
    if (area.id === "pickup") continue;
    const fee = area.fee ? ` (+${area.fee} ${countryCurrency})` : "";
    select.add(new Option(area.name[currentLang] + fee, area.id));
  }
  if ([...select.options].some(({ value }) => value === previous)) select.value = previous;
  const pickupEnabled = Boolean(settings.pickup?.enabled);
  document.getElementById("fulfillment-field").hidden = !pickupEnabled;
  if (!pickupEnabled) document.getElementById("f-fulfillment").value = "delivery";
  updateFulfillmentFields();
}

function updateFulfillmentFields() {
  const delivery = document.getElementById("f-fulfillment").value === "delivery";
  document.getElementById("delivery-field").hidden = !delivery;
  document.getElementById("address-field").hidden = !delivery;
  const address = document.getElementById("f-address");
  address.disabled = !delivery;
  address.required = delivery;
  if (!delivery) setFieldError(address, document.getElementById("err-address"), "");
  const fulfillment = currentFulfillment();
  const details = document.getElementById("pickup-details");
  const pickup = fulfillment?.method === "pickup";
  details.hidden = !pickup;
  details.textContent = pickup ? [fulfillment.address, fulfillment.instructions].filter(Boolean).join("\n") : "";
}

function setFieldError(input, error, key) {
  const text = key ? t(key, currentLang) : "";
  error.textContent = text;
  input.setCustomValidity(text);
  if (key) {
    error.dataset.i18n = key;
    input.setAttribute("aria-invalid", "true");
  } else {
    delete error.dataset.i18n;
    input.removeAttribute("aria-invalid");
  }
}

function clearFulfillmentError() {
  const error = document.getElementById("err-fulfillment");
  setFieldError(document.getElementById("f-area"), error, "");
  setFieldError(document.getElementById("f-fulfillment"), error, "");
}

function setupCheckout() {
  const form = document.getElementById("checkout-form");
  form.addEventListener("input", ({ target }) => {
    if (!target.hasAttribute("aria-invalid")) return;
    setFieldError(target, document.getElementById(target.getAttribute("aria-describedby")), "");
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const timing = getOrderTiming(settings);
    updateStoreStatus();
    if (!timing.allowed) return;
    const lines = getCartLines();
    const generalError = document.getElementById("form-general-err");
    generalError.textContent = lines.length ? "" : t("validation.empty_cart", currentLang);
    if (!lines.length) return;

    const fulfillment = currentFulfillment();
    const { customer, errors } = validateCheckout(Object.fromEntries(new FormData(form)), fulfillment);
    const fulfillmentField = document.getElementById("f-fulfillment").value ?
      document.getElementById("f-area") : document.getElementById("f-fulfillment");
    clearFulfillmentError();
    setFieldError(fulfillmentField, document.getElementById("err-fulfillment"), errors.fulfillment);
    for (const name of ["name", "phone", "address"]) {
      setFieldError(form.elements.namedItem(name), document.getElementById(`err-${name}`), errors[name]);
    }
    if (Object.keys(errors).length) {
      document.querySelector("#cart-drawer [aria-invalid='true']")?.focus();
      return;
    }
    const message = buildOrderMessage(currentLang, settings, lines, customer, getCartPricing(lines), {
      fulfillment, timingNote: timingMessage(timing), catalog: productsData,
    });
    window.open(buildWhatsAppLink(settings, message, currentLang), "_blank", "noopener");
  });
}

function renderReviews() {
  const container = document.getElementById("reviews");
  if (!container) return;
  const isAr = currentLang === "ar";
  const title = t("reviews.title", currentLang);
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
  document.getElementById("catalog-image-note").hidden = !productsData.products.some((product) => product.illustration !== false);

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
      const startPrefix = t("starting.from", currentLang);
      const priceText = price !== null ? `${startPrefix} ${price} ${currency}` : "";
      const unavailText = t("cart.unavailable", currentLang);
      const bestText = t("badge.bestseller", currentLang);
      const quickAddText = t("cart.quick_add", currentLang);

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
  document.getElementById("product-image-note").hidden = p.illustration === false;
  const productUrl = new URL(document.baseURI);
  if (document.querySelector('meta[name="store-product-pages"]')) {
    document.getElementById("product-link").href = new URL(`products/${p.id}/`, productUrl);
  } else {
    productUrl.search = new URLSearchParams({ product: p.id });
    productUrl.hash = "";
    document.getElementById("product-link").href = productUrl;
  }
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
  const availableSizes = productSizes(p);
  const currency = settings && settings.currency ? settings.currency[currentLang] : "";

  if (p.available === false) {
    sizesBox.innerHTML = "";
    if (addonsBox) addonsBox.innerHTML = "";
    priceEl.textContent = t("cart.unavailable", currentLang);
    addBtn.disabled = true;
    addBtn.textContent = t("cart.unavailable", currentLang);
  } else if (availableSizes.length === 0) {
    sizesBox.innerHTML = "";
    if (addonsBox) addonsBox.innerHTML = "";
    priceEl.textContent = t("price.not.set", currentLang);
    addBtn.disabled = true;
  } else {
    addBtn.disabled = false;
    addBtn.textContent = t("cart.add", currentLang);
    sizesBox.innerHTML = availableSizes
      .map((s, idx) => `<label class="size-radio-label"><input type="radio" name="size" value="${escapeHtml(s)}" ${idx === 0 ? "checked" : ""} /> <span>${escapeHtml(sizeName(productsData, s, currentLang))}</span></label>`)
      .join(" ");

    const allowedAddons = productAddons(productsData, p);
    if (addonsBox && allowedAddons.length > 0) {
      const addonsTitle = t("addons.title", currentLang);
      addonsBox.innerHTML = `
        <div class="addons-title">${addonsTitle}</div>
        <div class="addons-list">
          ${allowedAddons.map((a) => `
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
      const selected = [...modal.querySelectorAll('input[name="addon"]:checked')].map(({ value }) => value);
      const { price: unitPrice } = priceSelection(productsData, p, checked.value, selected);
      const qty = Math.min(20, Math.max(1, parseInt(qtyInput.value, 10) || 1));
      priceEl.textContent = `${unitPrice * qty} ${currency} (${unitPrice} ${currency} / ${sizeName(productsData, checked.value, currentLang)})`;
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
  renderCartDrawer();
  updateCartBadge();
}

function updateWhatsAppButton() {
  if (!settings) return;
  const link = document.getElementById("wa-float");
  link.href = buildWhatsAppLink(settings, undefined, currentLang);
  link.hidden = false;
}

async function init() {
  const errorBox = document.getElementById("error");
  const retry = errorBox.querySelector(".retry-btn");
  retry.disabled = true;
  try {
    settings = await loadSettings();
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
    productsData = await loadCatalog();
    configureCart(productsData, settings);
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
          const firstSize = productSizes(prod)[0];
          if (firstSize) {
            addToCart(prod.id, firstSize, 1, []);
            showToast(t("toast.added", currentLang));
          }
        }
        return;
      }
      const card = e.target.closest(".product-card");
      if (card) openModal(card.dataset.id, card.querySelector(".product-details"));
    });
  }

  for (const id of ["f-area", "f-fulfillment"]) {
    document.getElementById(id).addEventListener("change", () => {
      clearFulfillmentError();
      updateFulfillmentFields();
      renderCartDrawer();
    });
  }

  const promoBtn = document.getElementById("apply-promo-btn");
  if (promoBtn) {
    promoBtn.addEventListener("click", () => {
      const input = document.getElementById("promo-input");
      const msgEl = document.getElementById("promo-msg");
      const rawCode = (input ? input.value : "").trim().toUpperCase();
      if (!settings.promoCodes || !Object.hasOwn(settings.promoCodes, rawCode)) {
        setPromoCode(null);
        if (msgEl) {
          msgEl.className = "promo-msg err";
          msgEl.textContent = t("cart.promo_invalid", currentLang);
        }
      } else {
        setPromoCode(rawCode);
        if (msgEl) {
          msgEl.className = "promo-msg success";
          msgEl.textContent = t("cart.promo_applied", currentLang);
        }
      }
      renderCartDrawer();
    });
  }

  setLang(currentLang);
  if (fromRetry) menuContainer?.querySelector("button")?.focus();

  setupCheckout();

  const productId = document.querySelector('meta[name="store-product-id"]')?.content ||
    new URL(location.href).searchParams.get("product");
  if (productId) {
    const card = [...menuContainer.querySelectorAll(".product-card")].find(({ dataset }) => dataset.id === productId);
    if (card) openModal(productId, card.querySelector(".product-details"));
  }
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
