import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { publicSiteUrl } from "../js/checkout.js";
import { escapeHtml } from "../js/ui.js";
import { readStore, storeErrors, storeRoot } from "./store-files.js";

const store = await readStore();
const errors = storeErrors(store);
if (errors.length) throw new Error(errors.join("\n"));
const requestedUrl = process.env.SITE_URL || store.settings.publicUrl;
const base = publicSiteUrl(requestedUrl);
if (requestedUrl && !base) throw new Error("SITE_URL must be an HTTPS site URL, with an optional directory path.");
const root = resolve(storeRoot);
const destination = resolve(root, "dist");
const staging = await mkdtemp(join(root, ".cinabonita-build-"));
if (dirname(destination) !== root || dirname(staging) !== root || !basename(staging).startsWith(".cinabonita-build-")) {
  throw new Error("Unexpected build output path");
}

const template = await readFile(join(root, "index.html"), "utf8");
function render(product) {
  const productPath = product ? `products/${product.id}/` : "";
  const metadata = ['<meta name="store-product-pages" content="true" />'];
  if (base) {
    const absolute = escapeHtml(new URL(productPath, base).href);
    metadata.push(`<link rel="canonical" href="${absolute}" />`, `<meta property="og:url" content="${absolute}" />`);
  }
  if (product) {
    metadata.push('<base href="../../" />', `<meta name="store-product-id" content="${escapeHtml(product.id)}" />`);
  }
  let page = template.replace("<head>", () => `<head>\n  ${metadata.join("\n  ")}`);
  const image = product?.images[0] || "assets/images/logo-share.jpg";
  page = page.replace(/(<meta property="og:image" content=")[^"]*/, (_, prefix) =>
    prefix + escapeHtml(base ? new URL(image, base).href : image));
  if (!product) return page;
  const title = escapeHtml(`${product.name.ar} - ${store.settings.brandName.ar}`);
  const description = escapeHtml(product.description.ar);
  return page.replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`)
    .replace(/(<meta (?:property="og:title"|property="og:image:alt") content=")[^"]*/g, (_, prefix) => prefix + title)
    .replace(/(<meta (?:name="description"|property="og:description") content=")[^"]*/g, (_, prefix) => prefix + description);
}

try {
  await Promise.all(["assets", "css", "data", "js"].map((folder) =>
    cp(join(root, folder), join(staging, folder), { recursive: true })));
  await writeFile(join(staging, "index.html"), render());
  for (const product of store.catalog.products) {
    const folder = join(staging, "products", product.id);
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, "index.html"), render(product));
  }
  await rm(destination, { recursive: true, force: true });
  await rename(staging, destination);
  console.log(`Built storefront and ${store.catalog.products.length} product pages in dist/.`);
} finally {
  await rm(staging, { recursive: true, force: true });
}
