import { createServer } from "node:http";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readFile, writeFile } from "node:fs/promises";
import { validId, validImage } from "../js/catalog.js";
import { readStore, storeErrors, storeRoot, writeJson } from "./store-files.js";

const run = promisify(execFile);
const formFiles = new Map([
  ["/", ["admin/index.html", "text/html; charset=utf-8"]],
  ["/admin.js", ["admin/admin.js", "text/javascript; charset=utf-8"]],
  ["/admin.css", ["admin/admin.css", "text/css; charset=utf-8"]],
]);
const hash = (value) => createHash("sha256").update(value).digest("hex");
const version = (store) => hash(JSON.stringify(store));
const maxImageBytes = 3 * 1024 * 1024;
const policy = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";

function send(response, status, data, type = "application/json; charset=utf-8") {
  response.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "Content-Security-Policy": policy,
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
  response.end(type.startsWith("application/json") ? JSON.stringify(data) : data);
}

async function input(request) {
  let length = 0;
  const body = [];
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 4 * 1024 * 1024 + 128 * 1024) throw new Error("حجم البيانات أكبر من الحد المسموح.");
    body.push(chunk);
  }
  return JSON.parse(Buffer.concat(body).toString("utf8"));
}

function imageUpload(productId, upload) {
  if (!upload) return null;
  if (typeof upload !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(upload)) throw new Error("ملف الصورة غير صالح.");
  const bytes = Buffer.from(upload, "base64");
  if (!bytes.length || bytes.length > maxImageBytes) throw new Error("الحد الأقصى للصورة 3 ميغابايت.");
  let extension;
  if (bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) extension = "png";
  if (bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))) extension = "jpg";
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") extension = "webp";
  if (!extension) throw new Error("استخدم صورة WebP أو PNG أو JPEG.");
  return { path: `assets/images/${productId}-${hash(bytes).slice(0, 12)}.${extension}`, bytes };
}

async function editStore(root, draft, expectedVersion) {
  const store = await readStore(root);
  if (version(store) !== expectedVersion) {
    throw new Error("تغيّرت البيانات منذ فتح الصفحة. أعد تحميلها قبل الحفظ.");
  }
  let filename = "products";
  let upload = null;
  if (draft.action === "product") {
    const product = draft.product;
    if (!validId(product?.id)) throw new Error("اكتب رابطًا مختصرًا بأحرف إنجليزية صغيرة وأرقام وشرطات.");
    const index = store.catalog.products.findIndex(({ id }) => id === product.id);
    if (draft.create ? index !== -1 : index === -1) throw new Error("معرّف المنتج مكرر أو لم يعد موجودًا.");
    upload = imageUpload(product.id, draft.image);
    if (upload) product.images = [upload.path, ...(product.images || []).slice(1)];
    if (draft.create) store.catalog.products.push(product);
    else store.catalog.products[index] = product;
  } else if (draft.action === "size") {
    store.catalog.sizes.push(draft.size);
  } else if (draft.action === "settings") {
    filename = "settings";
    for (const key of ["storeHours", "afterHours", "pickup", "publicUrl", "whatsappNumber"]) {
      if (Object.hasOwn(draft.settings, key)) store.settings[key] = draft.settings[key];
    }
  } else {
    throw new Error("نوع التعديل غير معروف.");
  }
  const errors = storeErrors(store, root, new Set(upload ? [upload.path] : []));
  if (errors.length) throw new Error(errors.join("\n"));
  if (upload) await writeFile(join(root, upload.path), upload.bytes, { flag: "wx" }).catch((error) => {
    if (error.code !== "EEXIST") throw error;
  });
  await writeJson(join(root, "data", `${filename}.json`), store[filename === "products" ? "catalog" : "settings"]);
  return { ...store, version: version(store) };
}

function publishable(path) {
  return ["data/products.json", "data/settings.json"].includes(path) || validImage(path);
}

async function publishStore(root) {
  const errors = storeErrors(await readStore(root), root);
  if (errors.length) throw new Error(errors.join("\n"));
  const git = async (...args) => (await run("git", args, { cwd: root, windowsHide: true, timeout: 25_000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "Never" } })).stdout;
  if ((await git("branch", "--show-current")).trim() !== "main") throw new Error("افتح الفرع الرئيسي main قبل النشر.");
  const remote = (await git("remote", "get-url", "--push", "origin")).trim();
  if (!/^(?:https:\/\/github\.com\/|git@github\.com:)[\w.-]+\/[\w.-]+(?:\.git)?$/.test(remote)) {
    throw new Error("اضبط origin على مستودع GitHub قبل النشر.");
  }
  await git("merge-base", "--is-ancestor", "origin/main", "HEAD");
  const commits = (await git("log", "--format=", "--name-only", "-z", "--no-renames", "origin/main..HEAD")).split("\0").filter(Boolean);
  const staged = await git("diff", "--cached", "--name-only", "-z");
  const entries = (await git("status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames")).split("\0").filter(Boolean);
  const pending = entries.map((entry) => entry.slice(3));
  if (staged || [...pending, ...commits].some((path) => !publishable(path))) {
    throw new Error("توجد تغييرات برمجية أو ملفات مجهّزة في Git. انشر تغييرات أساس الموقع أولًا، ثم حدّث الكتالوج من اللوحة.");
  }
  if (pending.length) {
    await git("add", "-A", "--", ...pending);
    try {
      await git("commit", "-m", "Update Cinnabonita catalog and settings");
    } catch (error) {
      await git("restore", "--staged", "--", ...pending);
      throw error;
    }
  }
  await git("push", "origin", "HEAD:refs/heads/main");
}

export function createAdmin({ root = storeRoot, token = randomBytes(32).toString("hex"), publish = publishStore } = {}) {
  let mutation = false;
  const server = createServer(async (request, response) => {
    const address = server.address();
    const host = `127.0.0.1:${address.port}`;
    if (request.headers.host !== host) return send(response, 403, { error: "العنوان المحلي غير مطابق." });
    let route;
    try {
      route = new URL(request.url, `http://${host}`).pathname;
      if (request.method === "GET" && formFiles.has(route)) {
        const [file, type] = formFiles.get(route);
        return send(response, 200, await readFile(join(storeRoot, file)), type);
      }
      if (request.method === "GET" && validImage(route.slice(1))) {
        const relativePath = route.slice(1);
        const type = relativePath.endsWith(".webp") ? "image/webp" : relativePath.endsWith(".png") ? "image/png" : "image/jpeg";
        return send(response, 200, await readFile(join(root, relativePath)), type);
      }
      if (!["/api/store", "/api/publish"].includes(route)) return send(response, 404, { error: "المسار غير متاح." });
      const supplied = Buffer.from(request.headers.authorization || "");
      const expected = Buffer.from(`Bearer ${token}`);
      if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
        return send(response, 401, { error: "افتح رابط لوحة الإدارة المطبوع في الطرفية." });
      }
      if (route === "/api/store" && request.method === "GET") {
        const store = await readStore(root);
        return send(response, 200, { ...store, version: version(store) });
      }
      if (request.method !== "POST") return send(response, 405, { error: "طريقة الطلب غير مدعومة." });
      if (request.headers.origin && request.headers.origin !== `http://${host}`) return send(response, 403, { error: "الطلب من صفحة أخرى." });
      if (mutation) return send(response, 409, { error: "هناك تعديل جارٍ. حاول بعد انتهائه." });
      mutation = true;
      try {
        if (route === "/api/publish") {
          await publish(root);
          return send(response, 200, { published: true });
        }
        return send(response, 200, await editStore(root, await input(request), request.headers["if-match"]));
      } finally {
        mutation = false;
      }
    } catch (error) {
      if (error.code === "ENOENT" && !route?.startsWith("/api/")) return send(response, 404, { error: "الملف غير موجود." });
      if (route === "/api/publish" && error.cmd) {
        return send(response, 409, { error: "لم يكتمل النشر إلى GitHub. راجع صلاحية Git وحالة الفرع في الطرفية؛ التعديلات محفوظة محليًا." });
      }
      return send(response, 400, { error: error.message });
    }
  });
  return { server, token };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const { server, token } = createAdmin();
  server.listen(0, "127.0.0.1", () => {
    console.log(`لوحة إدارة سينابونيتا: http://127.0.0.1:${server.address().port}/#${token}`);
  });
}
