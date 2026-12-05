const byId = (id) => document.getElementById(id);
const products = byId("products");
const productForm = byId("product-form");
const sizeForm = byId("size-form");
const settingsForm = byId("settings-form");
const token = location.hash.slice(1) || sessionStorage.getItem("admin-token");
if (location.hash && token) {
  sessionStorage.setItem("admin-token", token);
  history.replaceState(null, "", location.pathname);
}
let store;
let product;
let previewImageUrl;
let busy = false;

function message(text, error = false) {
  const status = byId("status");
  status.textContent = text;
  status.dataset.error = String(error);
}

async function api(path, body) {
  const headers = { Authorization: `Bearer ${token || ""}` };
  if (body) {
    headers["Content-Type"] = "application/json";
    headers["If-Match"] = store.version;
  }
  const response = await fetch(path, { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function field(form, name) {
  return form.elements.namedItem(name);
}

function set(form, name, value) {
  field(form, name).value = value ?? "";
}

function updateProducts(selected) {
  products.replaceChildren(new Option("اختر منتجًا", ""));
  for (const entry of store.catalog.products) products.add(new Option(entry.name.ar, entry.id));
  products.value = selected || "";
}

function buildFields(container, items, type, values) {
  container.replaceChildren(...items.map((item) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = type;
    if (type === "number") {
      input.name = `price-${item.id}`;
      input.min = "0.01";
      input.step = "0.01";
      input.value = values[item.id] > 0 ? values[item.id] : "";
    } else {
      input.name = "addon";
      input.value = item.id;
      input.checked = values.includes(item.id);
    }
    label.append(item.name.ar, input);
    return label;
  }));
}

function openProduct(id) {
  product = store.catalog.products.find((item) => item.id === id);
  productForm.reset();
  products.value = id || "";
  byId("product-title").textContent = product ? "تعديل المنتج" : "إضافة منتج";
  const category = field(productForm, "category");
  category.replaceChildren(...store.catalog.categories.filter(({ id }) => id !== "all").map((item) => new Option(item.name.ar, item.id)));
  if (product) category.value = product.category;
  set(productForm, "id", product?.id);
  field(productForm, "id").readOnly = Boolean(product);
  for (const [lang, suffix] of [["ar", "Ar"], ["en", "En"]]) {
    set(productForm, `name${suffix}`, product?.name[lang]);
    set(productForm, `description${suffix}`, product?.description[lang]);
    set(productForm, `ingredients${suffix}`, product?.ingredients[lang].join("\n"));
  }
  field(productForm, "available").checked = product?.available ?? true;
  field(productForm, "illustration").checked = Boolean(product && product.illustration !== false);
  field(productForm, "bestseller").checked = Boolean(product?.bestseller);
  buildFields(byId("price-fields"), store.catalog.sizes, "number", product?.prices || {});
  const addOns = product ? product.addonIds ?? store.catalog.addons.map(({ id }) => id) : [];
  buildFields(byId("addon-fields"), store.catalog.addons, "checkbox", addOns);
  updatePreview();
}

function model(form) {
  const values = new FormData(form);
  const text = (key) => values.get(key)?.trim() || "";
  const translated = (prefix) => ({ ar: text(`${prefix}Ar`), en: text(`${prefix}En`) });
  const multiline = (key) => text(key).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return { ...product, id: text("id"), category: values.get("category"), name: translated("name"),
    description: translated("description"), ingredients: { ar: multiline("ingredientsAr"), en: multiline("ingredientsEn") },
    images: product?.images || [], illustration: values.has("illustration"), available: values.has("available"), bestseller: values.has("bestseller"),
    prices: Object.fromEntries(store.catalog.sizes.map(({ id }) => [id, text(`price-${id}`)]).filter(([, value]) => value).map(([id, value]) => [id, Number(value)])),
    addonIds: values.getAll("addon") };
}

function updatePreview() {
  if (!store) return;
  const item = model(productForm);
  const lang = byId("preview-lang").value;
  byId("preview").dir = lang === "ar" ? "rtl" : "ltr";
  byId("preview").lang = lang;
  byId("preview-name").textContent = item.name[lang];
  byId("preview-description").textContent = item.description[lang];
  const prices = Object.values(item.prices);
  byId("preview-price").textContent = prices.length ? `${Math.min(...prices)} ${store.settings.currency[lang]}` : "";
  const image = byId("preview-image");
  if (previewImageUrl) URL.revokeObjectURL(previewImageUrl);
  const file = field(productForm, "image").files[0];
  previewImageUrl = file ? URL.createObjectURL(file) : "";
  const source = previewImageUrl || item.images[0];
  image.hidden = !source;
  if (source) image.src = source;
  else image.removeAttribute("src");
}

function settingsFields() {
  const settings = store.settings;
  for (const name of ["openHour", "closeHour"]) set(settingsForm, name, settings.storeHours[name]);
  for (const name of ["publicUrl", "whatsappNumber", "afterHours"]) set(settingsForm, name, settings[name]);
  field(settingsForm, "pickup").checked = Boolean(settings.pickup?.enabled);
  for (const [lang, suffix] of [["ar", "Ar"], ["en", "En"]]) {
    set(settingsForm, `address${suffix}`, settings.pickup?.address[lang]);
    set(settingsForm, `instructions${suffix}`, settings.pickup?.instructions[lang]);
  }
}

function readImage(file) {
  if (!file) return null;
  if (file.size > 3 * 1024 * 1024) throw new Error("حجم الصورة أكبر من 3 ميغابايت.");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(new Error("تعذّر قراءة الصورة."));
    reader.readAsDataURL(file);
  });
}

async function perform(action) {
  if (busy) return;
  busy = true;
  const buttons = [...document.querySelectorAll("button")];
  buttons.forEach((button) => { button.disabled = true; });
  try {
    await action();
  } catch (error) {
    message(error.message, true);
  } finally {
    busy = false;
    buttons.forEach((button) => { button.disabled = false; });
  }
}

productForm.addEventListener("input", updatePreview);
byId("preview-lang").addEventListener("change", updatePreview);
products.addEventListener("change", () => openProduct(products.value));
byId("new-product").addEventListener("click", () => {
  openProduct("");
  field(productForm, "nameAr").focus();
});
productForm.addEventListener("submit", (event) => {
  event.preventDefault();
  perform(async () => {
    const item = model(productForm);
    const image = await readImage(field(productForm, "image").files[0]);
    store = await api("/api/store", { action: "product", create: !product, product: item, image });
    updateProducts(item.id);
    openProduct(item.id);
    message("حُفظ المنتج محليًا.");
  });
});
sizeForm.addEventListener("submit", (event) => {
  event.preventDefault();
  perform(async () => {
    const values = Object.fromEntries(new FormData(sizeForm));
    const draft = model(productForm);
    store = await api("/api/store", { action: "size", size: { id: values.id.trim(), name: { ar: values.ar.trim(), en: values.en.trim() } } });
    buildFields(byId("price-fields"), store.catalog.sizes, "number", draft.prices);
    sizeForm.reset();
    message("أُضيف المقاس. اختر سعره في المنتج الذي سيبيعه.");
  });
});
settingsForm.addEventListener("submit", (event) => {
  event.preventDefault();
  perform(async () => {
    const values = Object.fromEntries(new FormData(settingsForm));
    store = await api("/api/store", { action: "settings", settings: {
      storeHours: { openHour: Number(values.openHour), closeHour: Number(values.closeHour) },
      afterHours: values.afterHours, publicUrl: values.publicUrl.trim(), whatsappNumber: values.whatsappNumber.trim(),
      pickup: { enabled: Boolean(values.pickup), address: { ar: values.addressAr.trim(), en: values.addressEn.trim() },
        instructions: { ar: values.instructionsAr.trim(), en: values.instructionsEn.trim() } },
    } });
    settingsFields();
    message("حُفظت إعدادات المتجر محليًا.");
  });
});
byId("publish").addEventListener("click", () => perform(async () => {
  await api("/api/publish", {});
  message("رُفعت التعديلات المحفوظة إلى GitHub.");
}));

try {
  store = await api("/api/store");
  updateProducts();
  openProduct(store.catalog.products[0]?.id);
  settingsFields();
  byId("workspace").hidden = false;
  byId("publish").disabled = false;
} catch (error) {
  message(error.message, true);
}
