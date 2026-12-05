import { readFile, writeFile, rename, unlink } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { catalogErrors } from "../js/catalog.js";
import { settingsErrors } from "../js/checkout.js";

export const storeRoot = fileURLToPath(new URL("../", import.meta.url));

export async function readStore(root = storeRoot) {
  const [catalog, settings] = await Promise.all(["products", "settings"].map(async (name) =>
    JSON.parse(await readFile(join(root, "data", `${name}.json`), "utf8"))));
  return { catalog, settings };
}

export function storeErrors({ catalog, settings }, root = storeRoot, pendingImages = new Set()) {
  const exists = (path) => {
    if (pendingImages.has(path)) return true;
    const absolute = join(root, path);
    return existsSync(absolute) && statSync(absolute).isFile();
  };
  return [...catalogErrors(catalog, exists), ...settingsErrors(settings, exists)];
}

export async function writeJson(path, value) {
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
    await rename(temp, path);
  } finally {
    await unlink(temp).catch((error) => { if (error.code !== "ENOENT") throw error; });
  }
}
