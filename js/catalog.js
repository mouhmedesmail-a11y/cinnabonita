export const validId = (id) => typeof id === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);
export const validImage = (path) => typeof path === "string" && /^assets\/images\/[a-z0-9][a-z0-9._-]*\.(?:webp|png|jpg|jpeg)$/i.test(path);
export const bilingual = (value) => ["ar", "en"].every((lang) => typeof value?.[lang] === "string" && value[lang].trim());
export const validMoney = (value) => Number.isFinite(value) && value >= 0 && Number.isSafeInteger(Math.round(value * 100));

export function catalogErrors(catalog, imageExists = () => true) {
  const errors = [];
  function checkList(field, validate) {
    const entries = catalog?.[field];
    if (!Array.isArray(entries)) {
      errors.push(`${field}: expected an array`);
      return new Set();
    }
    const ids = new Set();
    for (const [index, item] of entries.entries()) {
      const label = `${field}.${item?.id ?? index}`;
      if (!validId(item?.id)) {
        errors.push(`${label}.id: use a lowercase identifier`);
        continue;
      }
      if (ids.has(item.id)) errors.push(`${label}.id: duplicate identifier`);
      ids.add(item.id);
      if (!bilingual(item.name)) errors.push(`${label}.name: Arabic and English are required`);
      validate?.(item, label);
    }
    return ids;
  }

  const categories = checkList("categories");
  const sizes = checkList("sizes");
  const addons = checkList("addons", (addon, label) => {
    if (!validMoney(addon.price)) errors.push(`${label}.price: invalid price`);
  });
  checkList("products", (product, label) => {
    if (!categories.has(product.category) || product.category === "all") errors.push(`${label}.category: select a product category`);
    if (!bilingual(product.description)) errors.push(`${label}.description: Arabic and English are required`);
    if (!["ar", "en"].every((lang) => Array.isArray(product.ingredients?.[lang]) &&
      product.ingredients[lang].every((ingredient) => typeof ingredient === "string"))) {
      errors.push(`${label}.ingredients: expected bilingual ingredient lists`);
    }
    if (!Array.isArray(product.images) || product.images.length === 0 ||
      product.images.some((path) => !validImage(path) || !imageExists(path))) errors.push(`${label}.images: missing or invalid image`);
    if (typeof product.available !== "boolean") errors.push(`${label}.available: expected availability`);
    if (product.illustration !== undefined && typeof product.illustration !== "boolean") {
      errors.push(`${label}.illustration: expected a boolean`);
    }
    const prices = Object.entries(product.prices || {});
    for (const [id, price] of prices) {
      if (!sizes.has(id) || !validMoney(price)) errors.push(`${label}.prices.${id}: invalid size or price`);
    }
    if (product.available && !prices.some(([, value]) => validMoney(value) && value > 0)) {
      errors.push(`${label}.prices: available products need a positive price`);
    }
    if (product.addonIds !== undefined && (!Array.isArray(product.addonIds) ||
      new Set(product.addonIds).size !== product.addonIds.length || product.addonIds.some((id) => !addons.has(id)))) {
      errors.push(`${label}.addonIds: select valid, unique add-ons`);
    }
  });
  return errors;
}

export function productSizes(product) {
  return Object.keys(product.prices || {}).filter((id) => validMoney(product.prices[id]) && product.prices[id] > 0);
}

export function productAddons(catalog, product) {
  return catalog.addons.filter(({ id }) => product.addonIds === undefined || product.addonIds.includes(id));
}

export function sizeName(catalog, id, lang) {
  return catalog?.sizes.find((size) => size.id === id)?.name[lang] || id;
}

export async function loadCatalog() {
  const response = await fetch("data/products.json");
  if (!response.ok) throw new Error(`Catalog HTTP ${response.status}`);
  const catalog = await response.json();
  const errors = catalogErrors(catalog);
  if (errors.length) throw new Error(errors.join("\n"));
  return catalog;
}
