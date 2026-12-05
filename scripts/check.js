import { readStore, storeErrors } from "./store-files.js";

const store = await readStore();
const errors = storeErrors(store);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`Catalog and settings passed validation (${store.catalog.products.length} products).`);
}
