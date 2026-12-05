import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { createAdmin } from "../scripts/admin-server.js";
import { storeRoot } from "../scripts/store-files.js";

test("admin protects edits, previews source data, validates products and saves a single-size listing", async () => {
  const tempRoot = resolve(tmpdir());
  const root = await mkdtemp(join(tempRoot, "cinnabonita-admin-test-"));
  assert.equal(dirname(root), tempRoot);
  assert.match(basename(root), /^cinnabonita-admin-test-/);
  const publishedRoots = [];
  const { server, token } = createAdmin({ root, publish: async (path) => publishedRoots.push(path) });
  try {
    await cp(join(storeRoot, "data"), join(root, "data"), { recursive: true });
    await mkdir(join(root, "assets"), { recursive: true });
    await cp(join(storeRoot, "assets", "images"), join(root, "assets", "images"), { recursive: true });
    await new Promise((complete, reject) => { server.on("error", reject).listen(0, "127.0.0.1", complete); });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const request = (path, options = {}) => fetch(origin + path, options);
    assert.equal((await request("/")).status, 200);
    assert.equal((await request("/api/store")).status, 401);
    const headers = { Authorization: `Bearer ${token}` };
    const current = await request("/api/store", { headers }).then((response) => response.json());
    const draft = { ...current.catalog.products[0], id: "test-eight-box", category: "boxes",
      name: { ar: "بوكس 8", en: "8-roll box" }, prices: { large: 250 }, addonIds: [] };
    const save = (body, version = current.version) => request("/api/store", { method: "POST",
      headers: { ...headers, "Content-Type": "application/json", "If-Match": version }, body: JSON.stringify(body) });
    const bad = await save({ action: "product", create: true, product: { ...draft, images: ["assets/images/missing.webp"] } });
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /test-eight-box\.images/);
    const image = await readFile(join(storeRoot, draft.images[0]), "base64");
    const saved = await save({ action: "product", create: true, product: draft, image });
    assert.equal(saved.status, 200);
    const next = await saved.json();
    const item = next.catalog.products.at(-1);
    assert.equal(item.id, draft.id);
    assert.deepEqual(item.prices, { large: 250 });
    assert.match(item.images[0], /test-eight-box-[a-f0-9]+\.webp$/);
    assert.equal((await request("/" + item.images[0])).status, 200);
    assert.equal((await save({ action: "product", create: false, product: draft })).status, 400);
    assert.equal((await request("/api/publish", { method: "POST", headers })).status, 200);
    assert.deepEqual(publishedRoots, [root]);
  } finally {
    await new Promise((complete) => server.close(complete));
    await rm(root, { recursive: true, force: true });
  }
});
