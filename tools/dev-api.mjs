/** Local development fallback only. Production API is apps/api (ASP.NET/PostgreSQL). */
import { createUserAdmin, insertUser, migrateUsers } from "./user-admin.mjs";
import { createGoogleVerifier } from "./google-auth.mjs";
import { createAnalytics } from "./ga4.mjs";
import { cleanCode, createCoupons } from "./coupons.mjs";
import http from "node:http";
import { createPayments, loadConfigKey } from "./payment-routes.mjs";
import {
  BROWSER_EVENTS,
  buildEvent,
  catalogCsv,
  catalogXml,
  createMarketing,
  metaCookies,
  purchaseData,
} from "./meta-capi.mjs";
import { createShipping } from "./delhivery.mjs";
import { DatabaseSync } from "node:sqlite";
import {
  scryptSync,
  randomBytes,
  timingSafeEqual,
  randomUUID,
  createHash,
} from "node:crypto";
import {
  readFileSync,
  mkdirSync,
  existsSync,
  statSync,
  createReadStream,
  createWriteStream,
  renameSync,
  rmSync,
  readdirSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
mkdirSync(path.join(root, ".local"), { recursive: true });
const dbPath = process.env.ZOUBA_DEV_DB || path.join(root, ".local/dev.sqlite");
// A new host may not have the data folder yet (e.g. ~/zouba-data on first start).
mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
const db = new DatabaseSync(dbPath);
// Uploads sit beside the database by default, so whatever disk keeps the data keeps the media.
const uploadDir = process.env.ZOUBA_UPLOAD_DIR
  ? path.resolve(root, process.env.ZOUBA_UPLOAD_DIR)
  : path.join(path.dirname(dbPath), "uploads");
mkdirSync(uploadDir, { recursive: true });
db.exec(
  `PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY,sku TEXT UNIQUE NOT NULL,data TEXT NOT NULL);CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,hash TEXT NOT NULL,salt TEXT NOT NULL,role TEXT NOT NULL);CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,customer_id TEXT NOT NULL,request_id TEXT UNIQUE NOT NULL,data TEXT NOT NULL);CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY,data TEXT NOT NULL);CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS categories(name TEXT PRIMARY KEY,data TEXT NOT NULL);`,
);
migrateUsers(db);
// A store with no products gets the stock-photo demo listings, unless ZOUBA_DEMO_PRODUCTS=0:
// a live store then starts empty, and removing its last product never brings the demos back.
if (
  process.env.ZOUBA_DEMO_PRODUCTS !== "0" &&
  !db.prepare("SELECT id FROM products LIMIT 1").get()
) {
  const add = db.prepare("INSERT INTO products(id,sku,data) VALUES(?,?,?)");
  for (const p of JSON.parse(
    readFileSync(path.join(root, "data/demo-products.json")),
  ))
    add.run(p.id, p.sku, JSON.stringify(p));
}
if (!db.prepare("SELECT id FROM settings").get())
  db.prepare("INSERT INTO settings VALUES(1,?)").run(
    JSON.stringify({
      id: 1,
      whatsApp: "",
      supportEmail: "",
      shippingFee: 0,
      freeShippingThreshold: 999,
      acceptManualOrders: false,
    }),
  );
const hash = (p, s) => scryptSync(p, s, 64).toString("hex");
if (process.argv.includes("--create-admin")) {
  const email = process.env.ZOUBA_ADMIN_EMAIL?.trim().toLowerCase(),
    password = process.env.ZOUBA_ADMIN_PASSWORD;
  if (!email || !password || password.length < 14)
    throw Error(
      "Provide ZOUBA_ADMIN_EMAIL and ZOUBA_ADMIN_PASSWORD (14+ characters)",
    );
  insertUser(db, hash, { email, name: "Store administrator", password, role: "Admin" });
  console.log("Administrator created.");
  process.exit(0);
}
if (process.argv.includes("--reset-admin-password")) {
  const email = process.env.ZOUBA_ADMIN_EMAIL?.trim().toLowerCase(),
    password = process.env.ZOUBA_ADMIN_PASSWORD;
  if (!email || !password || password.length < 14) {
    console.error(
      "Provide ZOUBA_ADMIN_EMAIL and ZOUBA_ADMIN_PASSWORD (14+ characters)",
    );
    process.exit(1);
  }
  const admin = db
    .prepare("SELECT id FROM users WHERE email=? AND role='Admin'")
    .get(email);
  if (!admin) {
    console.error("No administrator exists with that email.");
    process.exit(1);
  }
  const salt = randomBytes(16).toString("hex");
  db.prepare("UPDATE users SET hash=?,salt=?,disabled=0 WHERE id=?").run(
    hash(password, salt),
    salt,
    admin.id,
  );
  // Sign out existing sessions so only the new password grants access.
  db.prepare("DELETE FROM sessions WHERE user_id=?").run(admin.id);
  console.log("Administrator password reset.");
  process.exit(0);
}
if (
  process.env.ZOUBA_BOOTSTRAP_ADMIN === "1" &&
  process.env.ZOUBA_ADMIN_EMAIL &&
  process.env.ZOUBA_ADMIN_PASSWORD
) {
  const email = process.env.ZOUBA_ADMIN_EMAIL.trim().toLowerCase(),
    password = process.env.ZOUBA_ADMIN_PASSWORD;
  if (password.length < 14)
    console.error("ZOUBA_BOOTSTRAP_ADMIN skipped: password needs 14+ characters.");
  else {
    const existing = db
      .prepare("SELECT id, hash, salt, role, disabled FROM users WHERE email=?")
      .get(email);
    const salt = randomBytes(16).toString("hex");
    if (!existing) {
      insertUser(db, hash, { email, name: "Store administrator", password, role: "Admin" });
      console.log("Administrator created from ZOUBA_BOOTSTRAP_ADMIN settings.");
    } else if (
      existing.role !== "Admin" ||
      existing.disabled ||
      !timingSafeEqual(
        Buffer.from(hash(password, existing.salt), "hex"),
        Buffer.from(existing.hash, "hex"),
      )
    ) {
      // The hosting settings are the source of truth: a changed password (or role) is applied
      // on restart, and that account's existing sessions are signed out.
      db.prepare("UPDATE users SET hash=?, salt=?, role='Admin', disabled=0 WHERE id=?").run(
        hash(password, salt),
        salt,
        existing.id,
      );
      db.prepare("DELETE FROM sessions WHERE user_id=?").run(existing.id);
      console.log("Administrator password updated from ZOUBA_BOOTSTRAP_ADMIN settings.");
    } else console.log("Administrator from ZOUBA_BOOTSTRAP_ADMIN settings is up to date.");
  }
}
const settings = () =>
  JSON.parse(db.prepare("SELECT data FROM settings WHERE id=1").get().data);
const products = () =>
  db
    .prepare("SELECT data FROM products")
    .all()
    .map((r) => JSON.parse(r.data));
const saveProduct = (p) =>
  db
    .prepare(
      "INSERT INTO products VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET sku=excluded.sku,data=excluded.data",
    )
    .run(p.id, p.sku, JSON.stringify(p));
const sha256 = (v) => createHash("sha256").update(String(v)).digest("hex");
/** An order as sent to its customer: without the guest key hash. */
const publicOrder = ({ guestKeyHash, tracking, ...rest }) => rest;
/** An order in the customer's own history: of the shipment, only what they need to follow it. */
const customerOrder = ({ shipment, booking, pastShipments, ...order }) => ({
  ...publicOrder(order),
  ...(shipment ? { shipment: { waybill: shipment.waybill, mode: shipment.mode } } : {}),
});
/* Media paths: bundled files under /assets, or admin uploads named by the server. */
const imagePath =
  /^\/(?:assets\/[a-zA-Z0-9_.-]+|uploads\/[a-f0-9]{32})\.(?:webp|png|jpe?g|gif)$/;
const mediaPath =
  /^\/(?:assets\/[a-zA-Z0-9_.-]+|uploads\/[a-f0-9]{32})\.(?:webp|png|jpe?g|gif|mp4|webm)$/;
/* Categories are their own records so they can exist before any product uses them. */
const categoryRows = () =>
  db
    .prepare("SELECT data FROM categories")
    .all()
    .map((r) => JSON.parse(r.data))
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
const saveCategory = (c) =>
  db
    .prepare(
      "INSERT INTO categories VALUES(?,?) ON CONFLICT(name) DO UPDATE SET data=excluded.data",
    )
    .run(c.name, JSON.stringify(c));
/** A unique 3-letter SKU prefix: first letters of the name, then of its words, then a digit. */
function derivePrefix(name, taken) {
  const letters = name.toUpperCase().replace(/[^A-Z ]/g, "");
  const words = letters.split(/\s+/).filter(Boolean);
  const candidates = [
    letters.replace(/\s/g, "").slice(0, 3),
    words.map((w) => w[0]).join("").slice(0, 3),
    (words[0] || "CAT").slice(0, 2) + (words[1]?.[0] || words[0]?.[2] || "X"),
  ];
  for (const c of candidates) if (c.length === 3 && !taken.has(c)) return c;
  const base = (candidates[0] + "XX").slice(0, 2);
  for (let i = 1; i < 10; i++) if (!taken.has(base + i)) return base + i;
  return base + randomBytes(1).toString("hex").slice(0, 1).toUpperCase();
}
if (!db.prepare("SELECT name FROM categories LIMIT 1").get()) {
  const defaults = [
    "Earrings",
    "Jhumkas",
    "Necklaces and sets",
    "Bangles and bracelets",
    "Rings",
    "Bridal jewellery",
    "Festive jewellery",
    "Everyday jewellery",
  ];
  // Names differing only in letter case are one category; the store's own spelling wins.
  const names = [...defaults];
  for (const used of products().map((p) => p.category)) {
    const i = names.findIndex((n) => n.toLowerCase() === used.toLowerCase());
    if (i < 0) names.push(used);
    else names[i] = used;
  }
  const taken = new Set();
  names.forEach((name, position) => {
    const prefix = derivePrefix(name, taken);
    taken.add(prefix);
    saveCategory({ name, prefix, image: "", position });
  });
}
{
  // Clean up empty categories that only differ in letter case from another one (an early
  // seed could add the default "Bangles and bracelets" beside a store's "Bangles and Bracelets").
  const rows = categoryRows();
  const used = new Set(products().map((p) => p.category));
  for (const c of rows) {
    const twin = rows.find(
      (o) =>
        o !== c &&
        o.name.toLowerCase() === c.name.toLowerCase() &&
        (used.has(o.name) || o.position < c.position),
    );
    if (twin && !used.has(c.name))
      db.prepare("DELETE FROM categories WHERE name=?").run(c.name);
  }
}
/* Upload type is decided from the file's first bytes, never from its name. */
const uploadKinds = [
  { ext: "jpg", kind: "image", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: "png", kind: "image", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: "gif", kind: "image", test: (b) => /^GIF8[79]a$/.test(b.subarray(0, 6).toString("latin1")) },
  { ext: "webp", kind: "image", test: (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" },
  { ext: "mp4", kind: "video", test: (b) => b.subarray(4, 8).toString("latin1") === "ftyp" },
  { ext: "webm", kind: "video", test: (b) => b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) },
];
const uploadLimit = { image: 10 * 1024 * 1024, video: 50 * 1024 * 1024 };
/**
 * Streams a request body to a temp file, then keeps it only if it is an allowed image or video.
 * With `of` (an existing upload's 32-hex name) it stores that upload's small "-sm" twin instead.
 */
async function receiveUpload(req, of = "", variant = "sm") {
  const temp = path.join(uploadDir, ".incoming-" + randomBytes(8).toString("hex"));
  const out = createWriteStream(temp, { mode: 0o644 });
  let size = 0,
    head = Buffer.alloc(0),
    tooLarge = false;
  try {
    for await (const chunk of req) {
      size += chunk.length;
      if (size > uploadLimit.video) {
        tooLarge = true;
        break;
      }
      if (head.length < 16) head = Buffer.concat([head, chunk]).subarray(0, 16);
      if (!out.write(chunk)) await new Promise((r) => out.once("drain", r));
    }
  } finally {
    await new Promise((r) => out.end(r));
  }
  const kind = uploadKinds.find((k) => head.length >= 12 && k.test(head));
  const error = tooLarge
    ? [413, "Files must be at most 10 MB for images and 50 MB for videos."]
    : !size
      ? [400, "The file is empty."]
      : !kind
        ? [415, "Upload a JPG, PNG, WebP or GIF image, or an MP4 or WebM video."]
        : size > uploadLimit[kind.kind]
          ? [413, "Images must be at most 10 MB."]
          : of && kind.kind !== "image"
            ? [415, "A small version must be an image."]
            : of && variant === "feed" && !["jpg", "png"].includes(kind.ext)
              ? [415, "A catalogue copy must be a JPG or PNG."]
              : null;
  if (error) {
    rmSync(temp, { force: true });
    return { error };
  }
  const name = (of ? of + "-" + variant : randomBytes(16).toString("hex")) + "." + kind.ext;
  renameSync(temp, path.join(uploadDir, name));
  return { path: "/uploads/" + name, kind: kind.kind, size };
}
const marketing = createMarketing(db, loadConfigKey(root));
// ZOUBA_DELHIVERY_URL exists for the tests, which run their own stand-in for Delhivery.
const shipping = createShipping(db, loadConfigKey(root), { baseUrl: process.env.ZOUBA_DELHIVERY_URL });
// Studio also refreshes tracking when orders are opened, for hosts that put an idle app to sleep.
setInterval(shipping.syncIfDue, 5 * 60 * 1000).unref();
const analytics = createAnalytics(db, loadConfigKey(root));
// ZOUBA_GOOGLE_CERTS_URL exists for the tests, which sign tokens with their own key.
const verifyGoogle = createGoogleVerifier(
  process.env.ZOUBA_GOOGLE_CERTS_URL ? { certsUrl: process.env.ZOUBA_GOOGLE_CERTS_URL } : {},
);
// The hosting-settings administrator is managed there, so Studio can't lock it out.
const userAdmin = createUserAdmin(db, hash, {
  managedEmail:
    process.env.ZOUBA_BOOTSTRAP_ADMIN === "1" ? process.env.ZOUBA_ADMIN_EMAIL?.trim().toLowerCase() || "" : "",
});
/** Reports a purchase to Meta, if the shopper allowed ads measurement when ordering. */
function reportPurchase(order) {
  if (!order.tracking) return;
  const t = order.tracking;
  marketing.send([
    buildEvent({
      name: "Purchase",
      id: "order-" + order.id,
      url: t.url,
      ip: t.ip,
      userAgent: t.userAgent,
      fbp: t.fbp,
      fbc: t.fbc,
      email: order.email,
      phone: order.phone,
      custom: purchaseData(order),
    }),
  ]);
}
const coupons = createCoupons(db);
const payments = createPayments(db, root, {
  onPaid: reportPurchase,
  orderProblem: coupons.paymentProblem,
});
const trackLimits = new Map();
const couponLimits = new Map();
const pinLimits = new Map();
const publicAssets = path.join(root, "apps/web/public/assets");
/** A public JPEG/PNG URL for a stored image, or "" (Meta's catalogue does not accept WebP). */
function feedImageUrl(origin, src) {
  if (/^\/(?:assets|uploads)\/[\w.-]+\.(?:jpe?g|png)$/i.test(src)) return origin + src;
  let m = /^\/uploads\/([a-f0-9]{32})\.webp$/.exec(src);
  if (m) return existsSync(path.join(uploadDir, m[1] + "-feed.jpg")) ? `${origin}/uploads/${m[1]}-feed.jpg` : "";
  m = /^\/assets\/([\w.-]+)\.webp$/.exec(src);
  if (m) {
    const name = m[1] + "-feed.jpg";
    const there = [staticDir && path.join(staticDir, "assets", name), path.join(publicAssets, name)];
    return there.some((f) => f && existsSync(f)) ? `${origin}/assets/${name}` : "";
  }
  return "";
}
const limits = new Map();
const port = Number(process.env.PORT || 5080);
// ZOUBA_DEV_ORIGIN may list several origins, comma-separated (e.g. a hosted test site and its proxy).
const origins = (process.env.ZOUBA_DEV_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
/* Hosted test mode (all off by default, so local development is unchanged):
   ZOUBA_HOST=0.0.0.0        listen on all interfaces instead of loopback
   ZOUBA_STATIC_DIR=path     also serve the built storefront (single-page app)
   ZOUBA_TRUST_PROXY=1       rate-limit by the first X-Forwarded-For address
   ZOUBA_SECURE_COOKIE=1     mark the session cookie Secure (HTTPS only)
   ZOUBA_DEMO_PRODUCTS=0     start a new store with no demo products
   ZOUBA_CANONICAL_HOST=x    redirect www.x to https://x                        */
const host = process.env.ZOUBA_HOST || "127.0.0.1";
const staticDir = process.env.ZOUBA_STATIC_DIR
  ? path.resolve(root, process.env.ZOUBA_STATIC_DIR)
  : "";
const cookieFlags =
  "HttpOnly; SameSite=Strict; Path=/" +
  (process.env.ZOUBA_SECURE_COOKIE === "1" ? "; Secure" : "");
const clientAddress = (req) =>
  (process.env.ZOUBA_TRUST_PROXY === "1" &&
    String(req.headers["x-forwarded-for"] || "")
      .split(",")[0]
      .trim()) ||
  req.socket.remoteAddress;
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json",
};
/** Serves the built storefront; unknown paths fall back to index.html. */
function serveStatic(req, res, pathname) {
  let file;
  try {
    file = path.join(staticDir, decodeURIComponent(pathname));
  } catch {
    // Malformed escapes such as "/%" throw, which would otherwise stop the server.
    res.writeHead(400);
    return res.end();
  }
  if (!file.startsWith(staticDir + path.sep) && file !== staticDir) {
    res.writeHead(400);
    return res.end();
  }
  // A missing "-sm" photo falls back to its full-size original.
  if (!existsSync(file) && /-sm\.\w+$/.test(file) && existsSync(file.replace(/-sm(\.\w+)$/, "$1")))
    file = file.replace(/-sm(\.\w+)$/, "$1");
  if (!existsSync(file) || statSync(file).isDirectory())
    file = path.join(staticDir, "index.html");
  const ext = path.extname(file);
  res.writeHead(200, {
    "Content-Type": types[ext] || "application/octet-stream",
    "Cache-Control": pathname.startsWith("/assets/")
      ? "public, max-age=31536000, immutable"
      : "no-cache",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
  if (req.method === "HEAD") return res.end();
  createReadStream(file).pipe(res);
}
const HEAVY_PHOTO = 600 * 1024;
/**
 * The file to send for an upload's "-sm" (cards) or "-lg" (large slots) address. When that copy
 * was never stored, a photo over 600 KB is replaced by its 1200px "-feed.jpg", if there is one.
 */
function lightCopy(hex, variant, ext) {
  const own = path.join(uploadDir, hex + variant + "." + ext);
  if (existsSync(own)) return own;
  const original = path.join(uploadDir, hex + "." + ext);
  const jpeg = path.join(uploadDir, hex + "-feed.jpg");
  return existsSync(original) && statSync(original).size > HEAVY_PHOTO && existsSync(jpeg) ? jpeg : original;
}
/** Large uploaded photos that have no light copy yet, for Studio's "Speed up photos". */
function heavyPhotos() {
  if (!existsSync(uploadDir)) return [];
  return readdirSync(uploadDir)
    .filter((f) => /^[a-f0-9]{32}\.(?:png|jpg|webp)$/.test(f))
    .filter((f) => statSync(path.join(uploadDir, f)).size > HEAVY_PHOTO)
    .filter((f) => !existsSync(path.join(uploadDir, f.slice(0, 32) + "-feed.jpg")))
    .map((f) => "/uploads/" + f);
}
/** Serves an admin upload, with byte ranges so browsers can stream and seek video. */
function serveUpload(req, res, pathname) {
  const m = pathname.match(/^\/uploads\/([a-f0-9]{32})(-sm|-lg|-feed)?\.(jpg|png|gif|webp|mp4|webm)$/);
  let file = m && path.join(uploadDir, m[1] + (m[2] || "") + "." + m[3]);
  if (m && (m[2] === "-sm" || m[2] === "-lg")) file = lightCopy(m[1], m[2], m[3]);
  // A stand-in may be replaced by a lighter copy later, so it isn't cached for good.
  const standIn = !!m && path.basename(file) !== m[1] + (m[2] || "") + "." + m[3];
  if (!file || !existsSync(file)) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    return res.end("Not found");
  }
  const size = statSync(file).size;
  const headers = {
    "Content-Type": types[path.extname(file)],
    "Cache-Control": standIn ? "public, max-age=86400" : "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Accept-Ranges": "bytes",
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    let end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) {
      res.writeHead(416, { "Content-Range": `bytes */${size}` });
      return res.end();
    }
    res.writeHead(206, {
      ...headers,
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": end - start + 1,
    });
    if (req.method === "HEAD") return res.end();
    return createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...headers, "Content-Length": size });
  if (req.method === "HEAD") return res.end();
  createReadStream(file).pipe(res);
}
// ZOUBA_CANONICAL_HOST=zouba.in sends www.zouba.in to https://zouba.in (301/308).
const canonicalHost = (process.env.ZOUBA_CANONICAL_HOST || "").trim().toLowerCase();
const server = http.createServer(async (req, res) => {
  if (!URL.canParse(req.url, "http://localhost")) {
    res.writeHead(400);
    return res.end();
  }
  if (canonicalHost) {
    const reqHost = String(
      (process.env.ZOUBA_TRUST_PROXY === "1" &&
        String(req.headers["x-forwarded-host"] || "").split(",")[0].trim()) ||
        req.headers.host ||
        "",
    )
      .toLowerCase()
      .replace(/:\d+$/, "");
    if (reqHost === `www.${canonicalHost}`) {
      const safe = req.method === "GET" || req.method === "HEAD";
      res.writeHead(safe ? 301 : 308, {
        Location: `https://${canonicalHost}${req.url.startsWith("/") ? req.url : "/"}`,
      });
      return res.end();
    }
  }
  if (
    (req.method === "GET" || req.method === "HEAD") &&
    req.url.startsWith("/uploads/")
  )
    return serveUpload(req, res, new URL(req.url, "http://localhost").pathname);
  if (
    staticDir &&
    (req.method === "GET" || req.method === "HEAD") &&
    !req.url.startsWith("/api/") &&
    req.url !== "/api"
  )
    return serveStatic(req, res, new URL(req.url, "http://localhost").pathname);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  const reply = (status, data) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };
  const fail = (status, error) => reply(status, { error });
  try {
    const url = new URL(req.url, "http://localhost");
    const p = url.pathname.replace(/^\/api/, "");
    const method = req.method;
    const token = (req.headers.cookie || "")
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("zouba.dev="))
      ?.slice(10);
    const session = token
      ? db
          .prepare("SELECT * FROM sessions WHERE token=? AND expires>?")
          .get(token, Date.now())
      : null;
    const user = session
      ? db.prepare("SELECT * FROM users WHERE id=? AND disabled=0").get(session.user_id)
      : null;
    let body = {};
    let raw = "";
    if (method !== "GET" && method !== "HEAD") {
      const webhook = p === "/payments/webhook";
      if (
        !webhook &&
        req.headers.origin &&
        ![...origins, "http://terminal.local:4173"].includes(req.headers.origin)
      )
        return fail(403, "Origin denied.");
      if (!webhook && req.headers["x-zouba-request"] !== "1")
        return fail(403, "Request header required.");
      // Uploads stream to disk instead of going through the small JSON body reader.
      if (p === "/admin/uploads" && method === "POST") {
        if (!user || user.role !== "Admin")
          return fail(user ? 403 : 401, "Administrator access required.");
        if (Number(req.headers["content-length"]) > uploadLimit.video)
          return fail(413, "Files must be at most 10 MB for images and 50 MB for videos.");
        // ?of=<name> stores the small twin of an existing image upload.
        const of = url.searchParams.get("of") || "";
        if (of && !(/^[a-f0-9]{32}$/.test(of) && ["jpg", "png", "webp"].some((e) => existsSync(path.join(uploadDir, of + "." + e)))))
          return fail(400, "Unknown original upload.");
        const variant = url.searchParams.get("variant") === "feed" ? "feed" : "sm";
        const result = await receiveUpload(req, of, variant);
        return result.error ? fail(...result.error) : reply(200, result);
      }

      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 65536) return fail(413, "Request too large.");
        chunks.push(chunk);
      }
      raw = Buffer.concat(chunks);
      try {
        body = raw.length ? JSON.parse(raw.toString("utf8")) : {};
      } catch {
        return fail(400, "Invalid JSON.");
      }
    }
    if (
      (p.startsWith("/auth/") && method === "POST") ||
      (["/orders", "/payments/create", "/payments/verify"].includes(p) &&
        method === "POST")
    ) {
      const key = clientAddress(req);
      const now = Date.now();
      let l = limits.get(key);
      if (!l || l.until < now) {
        l = { count: 0, until: now + 60000 };
        limits.set(key, l);
      }
      if (++l.count > 10)
        return fail(429, "Too many requests. Try again shortly.");
    }
    const publicUser = (u) => ({ name: u.name, email: u.email, role: u.role });
    const startSession = (u) => {
      db.prepare("UPDATE users SET last_login=? WHERE id=?").run(new Date().toISOString(), u.id);
      const t = randomBytes(32).toString("hex");
      db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(t, u.id, Date.now() + 8 * 3600000);
      res.setHeader("Set-Cookie", `zouba.dev=${t}; ${cookieFlags}; Max-Age=28800`);
      return reply(200, publicUser(u));
    };
    if (p.startsWith("/admin") && (!user || user.role !== "Admin"))
      return fail(user ? 403 : 401, "Administrator access required.");
    if (await payments.handle({ p, method, body, raw, req, user, reply, fail }))
      return;
    if (await shipping.handle({ p, method, body, user, reply, fail, res, publicOrder })) return;
    if (p === "/health")
      return reply(200, { status: "ok", mode: "local-sqlite-fallback" });
    if (p === "/marketing/config" && method === "GET")
      return reply(200, marketing.publicConfig(req.headers.host));
    if ((p === "/feeds/meta-catalog.csv" || p === "/feeds/meta-catalog.xml") && method === "GET") {
      // Meta Commerce Manager fetches this on a schedule. Links must be absolute.
      const proto =
        (process.env.ZOUBA_TRUST_PROXY === "1" && String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim()) ||
        "http";
      const origin = `${proto}://${req.headers.host}`;
      let brand = "ZOUBA";
      try {
        brand = JSON.parse(settings().contentJson || "{}").storeName?.trim() || brand;
      } catch {}
      const xml = p.endsWith(".xml");
      const feed = (xml ? catalogXml : catalogCsv)({
        products: products(),
        origin,
        brand,
        includeDemo: marketing.read().includeDemoInFeed,
        imageUrl: (src) => feedImageUrl(origin, src),
      });
      res.writeHead(200, {
        "Content-Type": `${xml ? "application/xml" : "text/csv"}; charset=utf-8`,
        "Content-Disposition": `inline; filename="zouba-meta-catalog.${xml ? "xml" : "csv"}"`,
      });
      return res.end(feed);
    }
    if (p === "/track" && method === "POST") {
      // Browser events for Meta's Conversions API, only after the shopper accepted ads cookies.
      const key = clientAddress(req);
      const now = Date.now();
      let l = trackLimits.get(key);
      if (!l || l.until < now) trackLimits.set(key, (l = { count: 0, until: now + 60000 }));
      if (++l.count > 60) return fail(429, "Too many requests.");
      const custom = body.custom && typeof body.custom === "object" ? body.custom : {};
      if (
        body.consent !== true ||
        !BROWSER_EVENTS.includes(body.event) ||
        typeof body.eventId !== "string" ||
        !/^[\w-]{8,64}$/.test(body.eventId) ||
        (body.url !== undefined && (typeof body.url !== "string" || body.url.length > 500))
      )
        return fail(400, "Invalid tracking event.");
      const ids = Array.isArray(custom.content_ids)
        ? custom.content_ids.filter((x) => typeof x === "string" && x.length <= 64).slice(0, 20)
        : [];
      marketing.send([
        buildEvent({
          name: body.event,
          id: body.eventId,
          url: body.url,
          ip: key,
          userAgent: String(req.headers["user-agent"] || "").slice(0, 400),
          ...metaCookies(req.headers.cookie),
          custom: {
            ...(Number.isFinite(custom.value) ? { value: custom.value, currency: "INR" } : {}),
            ...(ids.length ? { content_ids: ids, content_type: "product" } : {}),
            ...(Number.isInteger(custom.num_items) ? { num_items: custom.num_items } : {}),
          },
        }),
      ]);
      return reply(202, {});
    }
    if (p === "/admin/marketing" && method === "GET") return reply(200, marketing.adminView(req.headers.host));
    if (p === "/admin/marketing" && method === "PUT") {
      try {
        return reply(200, marketing.save(body, user.id));
      } catch (e) {
        return fail(400, e.message);
      }
    }
    if (p === "/admin/marketing/test" && method === "POST") {
      const c = marketing.read();
      if (!c.pixelId || !c.accessToken) return fail(400, "Save a Pixel ID and access token first.");
      const result = await marketing.send([
        buildEvent({
          name: "PageView",
          id: "test-" + randomUUID(),
          url: typeof body.url === "string" ? body.url.slice(0, 500) : undefined,
          ip: clientAddress(req),
          userAgent: String(req.headers["user-agent"] || "").slice(0, 400),
        }),
      ]);
      marketing.audit(user.id, "marketing_test_event_" + (result.sent ? "sent" : "failed"));
      return result.sent
        ? reply(200, {
            message: c.testEventCode
              ? "Test event sent. Check Events Manager → Test events."
              : "Event sent. Add a test event code to see it under Test events.",
          })
        : fail(502, "Meta did not accept the event: " + result.reason);
    }
    if (p === "/settings" && method === "GET") return reply(200, settings());
    if (p === "/categories") {
      // Storefront: categories with something to buy, in the admin's order.
      const used = new Set(products().filter((x) => x.active).map((x) => x.category));
      const list = categoryRows().filter((c) => used.has(c.name));
      // ?detail=1 adds each category's cover photo for collection tiles.
      return reply(
        200,
        url.searchParams.get("detail") === "1"
          ? list.map((c) => ({ name: c.name, image: c.image }))
          : list.map((c) => c.name),
      );
    }
    if (p === "/products" && method === "GET") {
      const q = url.searchParams;
      let a = products().filter((p) => p.active);
      if (q.get("search")) {
        const s = q.get("search").toLowerCase();
        a = a.filter((p) => (p.name + " " + p.sku).toLowerCase().includes(s));
      }
      if (q.get("category"))
        a = a.filter((p) => p.category === q.get("category"));
      if (q.get("min"))
        a = a.filter((p) => (p.salePrice ?? p.price) >= Number(q.get("min")));
      if (q.get("max"))
        a = a.filter((p) => (p.salePrice ?? p.price) <= Number(q.get("max")));
      if (q.get("offers") === "1") a = a.filter((p) => p.salePrice != null);
      const sort = q.get("sort");
      const discount = (p) => (p.salePrice == null ? 0 : 1 - p.salePrice / p.price);
      a.sort((a, b) =>
        sort === "price-asc"
          ? (a.salePrice ?? a.price) - (b.salePrice ?? b.price)
          : sort === "price-desc"
            ? (b.salePrice ?? b.price) - (a.salePrice ?? a.price)
            : sort === "newest"
              ? b.id - a.id
              : sort === "discount"
                ? discount(b) - discount(a) || b.popularity - a.popularity
                : b.popularity - a.popularity,
      );
      const total = a.length,
        page = Math.max(1, Number(q.get("page")) || 1),
        pageSize = Math.min(48, Math.max(1, Number(q.get("pageSize")) || 12));
      return reply(200, {
        items: a.slice((page - 1) * pageSize, page * pageSize),
        total,
        page,
        pageSize,
      });
    }
    if (/^\/products\/\d+$/.test(p) && method === "GET") {
      const a = products().find(
        (x) => x.id === Number(p.split("/")[2]) && x.active,
      );
      return a ? reply(200, a) : fail(404, "Product not found.");
    }
    if (p === "/auth/register" && method === "POST") {
      const email = String(body.email || "")
          .trim()
          .toLowerCase(),
        password = String(body.password || ""),
        name = String(body.name || "").trim();
      if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        email.length > 254 ||
        password.length < 12 ||
        password.length > 128 ||
        name.length < 1 ||
        name.length > 100
      )
        return fail(
          400,
          "Valid name, email and 12–128 character password are required.",
        );
      if (db.prepare("SELECT id FROM users WHERE email=?").get(email))
        return fail(409, "Unable to register. Try signing in.");
      insertUser(db, hash, { email, name, password, role: "Customer" });
      return reply(200, { message: "Account created. Please sign in." });
    }
    if (p === "/auth/login" && method === "POST") {
      const u = db.prepare("SELECT * FROM users WHERE email=?").get(
        String(body.email || "")
          .trim()
          .toLowerCase(),
      );
      const salt = u?.salt || "dummy-password-comparison";
      const candidate = Buffer.from(
        hash(String(body.password || ""), salt),
        "hex",
      );
      if (!u || !timingSafeEqual(candidate, Buffer.from(u.hash, "hex")))
        return fail(401, "Invalid email or password.");
      if (u.disabled)
        return fail(403, "This account has been turned off. Please contact the store.");
      return startSession(u);
    }
    if (p === "/auth/options" && method === "GET")
      return reply(200, { googleClientId: userAdmin.signInConfig().googleClientId });
    if (p === "/auth/google" && method === "POST") {
      const clientId = userAdmin.signInConfig().googleClientId;
      if (!clientId) return fail(404, "Google sign-in is not turned on for this store.");
      let profile;
      try {
        profile = await verifyGoogle(body.credential, clientId);
      } catch (e) {
        console.error("Google sign-in refused:", e.message);
        return fail(401, "Google sign-in didn't work. Please try again.");
      }
      const found = userAdmin.googleAccount(profile);
      return found.error ? fail(...found.error) : startSession(found.user);
    }
    if (p === "/auth/me")
      return user ? reply(200, publicUser(user)) : fail(401, "Please sign in.");
    if (p === "/auth/logout" && method === "POST") {
      if (token) db.prepare("DELETE FROM sessions WHERE token=?").run(token);
      res.setHeader(
        "Set-Cookie",
        `zouba.dev=; ${cookieFlags}; Max-Age=0`,
      );
      return reply(200, {});
    }
    if (p === "/auth/recovery")
      return reply(202, {
        message:
          "Contact the store support address. Automated password reset is not enabled; no email has been sent.",
      });
    if (/^\/shipping\/pincode\/[1-9]\d{5}$/.test(p) && method === "GET") {
      const key = clientAddress(req);
      const now = Date.now();
      let l = pinLimits.get(key);
      if (!l || l.until < now) pinLimits.set(key, (l = { count: 0, until: now + 60000 }));
      if (++l.count > 20) return fail(429, "Too many requests.");
      return reply(200, await shipping.checkPin(p.split("/")[3]));
    }
    if (p === "/coupons/check" && method === "POST") {
      // Its own limit: slows down guessing codes without using up the shopper's order attempts.
      const key = clientAddress(req);
      const now = Date.now();
      let l = couponLimits.get(key);
      if (!l || l.until < now) couponLimits.set(key, (l = { count: 0, until: now + 60000 }));
      if (++l.count > 10) return fail(429, "Too many tries. Please wait a minute and try again.");
      if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50)
        return fail(400, "Your bag is empty.");
      const all = products();
      let paise = 0;
      for (const line of body.items) {
        const product = all.find((x) => x.id === line?.productId && x.active);
        if (!product || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 20)
          return fail(409, "An item in your bag is no longer available.");
        paise += Math.round((product.salePrice ?? product.price) * 100) * line.quantity;
      }
      const result = coupons.quote(body.code, paise / 100, {
        customerId: user?.id,
        phone: body.phone,
        email: body.email,
      });
      return result.error ? fail(409, result.error) : reply(200, result);
    }
    // Order history needs an account; placing an order does not (guest checkout).
    if (p === "/orders" && method === "GET" && !user)
      return fail(401, "Please sign in to continue.");
    if (p === "/orders" && method === "GET")
      return reply(
        200,
        db
          .prepare(
            "SELECT data FROM orders WHERE customer_id=? ORDER BY rowid DESC",
          )
          .all(user.id)
          .map((r) => customerOrder(JSON.parse(r.data))),
      );
    if (
      ["/orders", "/payments/create", "/payments/verify"].includes(p) &&
      method === "POST"
    ) {
      const i = body;
      const validString = (x, min, max) =>
        typeof x === "string" && x.trim().length >= min && x.length <= max;
      if (
        !validString(i.name, 2, 100) ||
        !validString(i.email, 3, 254) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(i.email) ||
        !/^[6-9]\d{9}$/.test(i.phone) ||
        !/^[1-9]\d{5}$/.test(i.pin) ||
        !validString(i.address, 10, 500) ||
        !validString(i.city, 2, 100) ||
        !validString(i.state, 2, 100) ||
        !Array.isArray(i.items) ||
        !i.items.length ||
        i.items.length > 50 ||
        !i.items.every(
          (x) =>
            Number.isInteger(x.productId) &&
            Number.isInteger(x.quantity) &&
            x.quantity > 0 &&
            x.quantity <= 20,
        ) ||
        !/^[0-9a-f-]{36}$/i.test(i.requestId) ||
        (!user && !/^[0-9a-f-]{36}$/i.test(i.guestKey))
      )
        return fail(400, "Check your contact, Indian address and cart fields.");
      // Before the repeat-request check: nothing may wait between that check and saving the order.
      if (!(await shipping.checkPin(i.pin)).serviceable)
        return fail(409, "Sorry, our courier doesn't deliver to this PIN code yet.");
      // Guests prove ownership of their order (retries, payment) with a random key; only its hash is kept.
      const guestKeyHash = user ? null : sha256(i.guestKey);
      const old = db
        .prepare("SELECT * FROM orders WHERE request_id=?")
        .get(i.requestId);
      if (old) {
        const previous = JSON.parse(old.data);
        const owns = user
          ? old.customer_id === user.id
          : !!previous.guestKeyHash && previous.guestKeyHash === guestKeyHash;
        // Never hand back an order priced with a different coupon from the one now on screen.
        if (owns && (previous.couponCode || "") !== cleanCode(i.couponCode))
          return fail(409, "Your coupon changed. Reload the page and try again.");
        return owns ? reply(200, publicOrder(previous)) : fail(409, "Request conflict.");
      }
      const s = settings();
      const mode = i.paymentMode || "manual",
        options = payments.publicOptions();
      if (
        !["manual", "cod", "razorpay"].includes(mode) ||
        (mode === "manual" && !s.acceptManualOrders) ||
        (mode === "cod" && !options.codEnabled) ||
        (mode === "razorpay" && !options.enabled)
      )
        return fail(409, "Selected payment mode is unavailable.");
      if (
        mode === "razorpay" &&
        options.mode === "live" &&
        products().some(
          (p) => i.items.some((l) => l.productId === p.id) && p.isDemo,
        )
      )
        return fail(409, "Demo products cannot accept live payments.");
      db.exec("BEGIN IMMEDIATE");
      try {
        const grouped = new Map();
        for (const l of i.items)
          grouped.set(
            l.productId,
            (grouped.get(l.productId) || 0) + l.quantity,
          );
        const all = products(),
          items = [];
        for (const [id, quantity] of grouped) {
          const product = all.find((p) => p.id === id && p.active);
          if (!product || quantity > 20 || product.stock < quantity) {
            db.exec("ROLLBACK");
            return fail(409, "Item unavailable or quantity exceeds stock.");
          }
          product.stock -= quantity;
          saveProduct(product);
          items.push({
            productId: id,
            sku: product.sku,
            name: product.name,
            quantity,
            unitPrice: product.salePrice ?? product.price,
          });
        }
        const subtotal =
            items.reduce(
              (n, l) => n + Math.round(l.unitPrice * 100) * l.quantity,
              0,
            ) / 100,
          shipping = subtotal >= s.freeShippingThreshold ? 0 : s.shippingFee;
        let coupon = null;
        if (cleanCode(i.couponCode)) {
          coupon = coupons.quote(i.couponCode, subtotal, {
            customerId: user?.id,
            phone: i.phone,
            email: i.email,
          });
          // The shopper agreed to the discount they saw, so a different one is never charged silently.
          if (!coupon.error && i.couponDiscount !== coupon.discount)
            coupon.error = "The discount for this coupon has changed. Please apply it again.";
          if (coupon.error) {
            db.exec("ROLLBACK");
            return fail(409, coupon.error);
          }
        }
        const discount = coupon?.discount || 0;
        const order = {
          id: randomUUID(),
          customerId: user ? user.id : null,
          ...(user ? {} : { guest: true, guestKeyHash }),
          name: i.name,
          email: i.email,
          phone: i.phone,
          address: i.address,
          city: i.city,
          state: i.state,
          pin: i.pin,
          items,
          subtotal,
          ...(coupon ? { couponCode: coupon.code, discount } : {}),
          shipping,
          total: Math.round((subtotal - discount + shipping) * 100) / 100,
          status:
            mode === "razorpay"
              ? "PendingPayment"
              : "PendingManualConfirmation",
          paymentMode: mode,
          gatewayMode: mode === "razorpay" ? options.mode : null,
          paymentStatus: "Unpaid",
          createdAt: new Date().toISOString(),
          requestId: i.requestId,
          // Kept only when the shopper accepted ads measurement, to report the purchase to Meta.
          ...(i.consent === true
            ? {
                tracking: {
                  ip: clientAddress(req),
                  userAgent: String(req.headers["user-agent"] || "").slice(0, 400),
                  ...metaCookies(req.headers.cookie),
                  url: typeof i.pageUrl === "string" ? i.pageUrl.slice(0, 500) : undefined,
                },
              }
            : {}),
        };
        db.prepare("INSERT INTO orders VALUES(?,?,?,?)").run(
          order.id,
          user ? user.id : "guest",
          i.requestId,
          JSON.stringify(order),
        );
        db.exec("COMMIT");
        // Cash and manual orders count as purchases when placed; online ones once paid.
        if (mode !== "razorpay") reportPurchase(order);
        return reply(200, publicOrder(order));
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    }
    if (p === "/admin/overview") {
      const o = db
          .prepare("SELECT data FROM orders")
          .all()
          .map((r) => JSON.parse(r.data)),
        ps = products();
      return reply(200, {
        orders: o.length,
        customers: db
          .prepare("SELECT count(*) n FROM users WHERE role='Customer'")
          .get().n,
        products: ps.filter((p) => p.active).length,
        paidSales: o
          .filter((o) => o.paymentStatus === "Paid")
          .reduce((n, o) => n + o.total, 0),
        lowStock: ps.filter((p) => p.active && p.stock <= 5),
      });
    }
    if (p === "/admin/uploads/heavy" && method === "GET") return reply(200, heavyPhotos());
    if (p === "/admin/products" && method === "GET")
      return reply(200, products());
    if (
      (p === "/admin/products" && method === "POST") ||
      (/^\/admin\/products\/\d+$/.test(p) && method === "PUT")
    ) {
      const x = body;
      const id =
        method === "POST"
          ? Math.max(0, ...products().map((p) => p.id)) + 1
          : Number(p.split("/")[3]);
      if (method === "PUT" && !products().some((p) => p.id === id))
        return fail(404, "Product not found.");
      if (
        typeof x.name !== "string" ||
        !x.name.trim() ||
        x.name.length > 150 ||
        !/^[A-Za-z0-9_-]{1,64}$/.test(x.sku) ||
        typeof x.category !== "string" ||
        !x.category ||
        x.category.length > 100 ||
        !Number.isFinite(x.price) ||
        x.price <= 0 ||
        x.price > 1000000 ||
        !Number.isInteger(x.stock) ||
        x.stock < 0 ||
        x.stock > 100000 ||
        (x.salePrice !== null &&
          (!Number.isFinite(x.salePrice) ||
            x.salePrice <= 0 ||
            x.salePrice >= x.price)) ||
        !imagePath.test(x.image) ||
        String(x.gallery || "")
          .split("|")
          .filter(Boolean)
          .some((v) => !mediaPath.test(v)) ||
        String(x.gallery || "").split("|").filter(Boolean).length > 20 ||
        String(x.description).length > 10000
      )
        return fail(400, "Invalid product fields.");
      if (!categoryRows().some((c) => c.name === x.category))
        return fail(400, "Choose an existing category, or create it first.");
      if (products().some((p) => p.id !== id && p.sku === x.sku))
        return fail(409, "SKU already exists.");
      const product = { ...x, id, active: !!x.active, isDemo: !!x.isDemo };
      saveProduct(product);
      return reply(200, product);
    }
    if (p === "/admin/categories" && method === "GET") {
      const all = products();
      return reply(
        200,
        categoryRows().map((c) => ({
          ...c,
          products: all.filter((x) => x.category === c.name).length,
        })),
      );
    }
    if (p === "/admin/categories" && method === "POST") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const rows = categoryRows();
      if (!name || name.length > 100)
        return fail(400, "Enter a category name of up to 100 characters.");
      if (rows.some((c) => c.name.toLowerCase() === name.toLowerCase()))
        return fail(409, "A category with this name already exists.");
      const taken = new Set(rows.map((c) => c.prefix));
      const prefix = body.prefix
        ? String(body.prefix).trim().toUpperCase()
        : derivePrefix(name, taken);
      if (!/^[A-Z0-9]{2,6}$/.test(prefix))
        return fail(400, "SKU prefix must be 2–6 letters or digits.");
      if (taken.has(prefix))
        return fail(409, "Another category already uses this SKU prefix.");
      if (body.image && !imagePath.test(body.image))
        return fail(400, "Cover image must be an uploaded or /assets/ image.");
      const c = {
        name,
        prefix,
        image: body.image || "",
        position: Math.max(-1, ...rows.map((r) => r.position)) + 1,
      };
      saveCategory(c);
      return reply(200, { ...c, products: 0 });
    }
    if (p === "/admin/categories" && method === "PUT") {
      // Rename (from → to), and optionally change the SKU prefix or cover image.
      const rows = categoryRows();
      const current = rows.find((c) => c.name === body.from);
      const to = typeof body.to === "string" ? body.to.trim() : "";
      if (typeof body.from !== "string" || !to || to.length > 100)
        return fail(400, "Valid category names required.");
      if (
        to !== body.from &&
        rows.some((c) => c.name.toLowerCase() === to.toLowerCase() && c.name !== body.from)
      )
        return fail(409, "A category with this name already exists.");
      const prefix =
        body.prefix === undefined
          ? current?.prefix
          : String(body.prefix).trim().toUpperCase();
      if (current && !/^[A-Z0-9]{2,6}$/.test(prefix))
        return fail(400, "SKU prefix must be 2–6 letters or digits.");
      if (current && rows.some((c) => c.name !== body.from && c.prefix === prefix))
        return fail(409, "Another category already uses this SKU prefix.");
      if (body.image && !imagePath.test(body.image))
        return fail(400, "Cover image must be an uploaded or /assets/ image.");
      db.exec("BEGIN IMMEDIATE");
      try {
        let updated = 0;
        for (const product of products().filter((x) => x.category === body.from)) {
          product.category = to;
          saveProduct(product);
          updated++;
        }
        if (current) {
          db.prepare("DELETE FROM categories WHERE name=?").run(body.from);
          saveCategory({
            ...current,
            name: to,
            prefix,
            image: body.image === undefined ? current.image : body.image || "",
          });
        }
        db.exec("COMMIT");
        return reply(200, { updated });
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    }
    if (p.startsWith("/admin/categories/") && method === "DELETE") {
      const name = decodeURIComponent(p.slice("/admin/categories/".length));
      if (!categoryRows().some((c) => c.name === name))
        return fail(404, "Category not found.");
      const used = products().filter((x) => x.category === name).length;
      if (used)
        return fail(
          409,
          `${used} product${used === 1 ? " uses" : "s use"} this category. Move them first.`,
        );
      db.prepare("DELETE FROM categories WHERE name=?").run(name);
      return reply(200, {});
    }
    if (userAdmin.handle({ p, method, body, user, token, reply, fail })) return;
    if (coupons.handle({ p, method, body, reply, fail })) return;
    if (p === "/admin/analytics/settings" && method === "GET") return reply(200, analytics.adminView());
    if (p === "/admin/analytics/settings" && method === "PUT") {
      try {
        return reply(200, analytics.save(body));
      } catch (e) {
        return fail(400, e.message);
      }
    }
    if (p.startsWith("/admin/analytics/report/") && method === "GET") {
      const q = Object.fromEntries(url.searchParams);
      try {
        return reply(200, await analytics.report(p.slice(24), q, { refresh: q.refresh === "1" }));
      } catch (e) {
        return fail(e.status || 400, e.message);
      }
    }
    if (p === "/admin/customers" && method === "GET") {
      const allOrders = db
        .prepare("SELECT data FROM orders")
        .all()
        .map((r) => JSON.parse(r.data))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const summarise = (base, mine) => {
        const latest = mine[0];
        return {
          ...base,
          phone: latest?.phone || "",
          address: latest
            ? `${latest.address}, ${latest.city}, ${latest.state} ${latest.pin}`
            : "",
          orders: mine.length,
          paidTotal: mine
            .filter((o) => o.paymentStatus === "Paid")
            .reduce((n, o) => n + o.total, 0),
          lastOrderAt: latest?.createdAt || null,
        };
      };
      // Only contact fields are returned: never password hashes, salts or sessions.
      const customers = db
        .prepare("SELECT id,email,name FROM users WHERE role='Customer'")
        .all()
        .map((u) =>
          summarise(
            { id: u.id, name: u.name, email: u.email, guest: false },
            allOrders.filter((o) => o.customerId === u.id),
          ),
        );
      // Guest buyers (no account) are grouped by email address.
      const guests = new Map();
      for (const o of allOrders)
        if (!o.customerId) {
          const key = o.email.trim().toLowerCase();
          guests.set(key, [...(guests.get(key) || []), o]);
        }
      for (const [email, mine] of guests)
        customers.push(summarise({ id: "guest:" + email, name: mine[0].name, email, guest: true }, mine));
      customers.sort((a, b) => (b.lastOrderAt || "").localeCompare(a.lastOrderAt || ""));
      return reply(200, customers);
    }
    if (p === "/admin/orders" && method === "GET") {
      shipping.syncIfDue();
      return reply(
        200,
        db
          .prepare("SELECT data FROM orders ORDER BY rowid DESC LIMIT 200")
          .all()
          .map((r) => publicOrder(JSON.parse(r.data))),
      );
    }
    if (/^\/admin\/orders\/[0-9a-f-]+\/status$/.test(p) && method === "PUT") {
      const id = p.split("/")[3];
      const row = db.prepare("SELECT data FROM orders WHERE id=?").get(id);
      if (!row) return fail(404, "Order not found.");
      const o = JSON.parse(row.data),
        allowed = {
          PendingPayment: ["Cancelled"],
          PendingManualConfirmation: ["Confirmed", "Cancelled"],
          Confirmed: ["Processing", "Cancelled"],
          Processing: ["Shipped", "Cancelled"],
          Shipped: ["Delivered", "Returned"],
          Delivered: [],
          Returned: [],
          Cancelled: [],
        };
      if (!allowed[o.status]?.includes(body.status))
        return fail(409, "This status transition is not allowed.");
      if (body.status === "Cancelled" && (o.shipment || o.booking))
        return fail(409, "Cancel the Delhivery shipment first, then the order.");
      const cashOrder =
        ["cod", "manual"].includes(o.paymentMode || "manual") &&
        o.paymentStatus === "Unpaid";
      if (body.cashReceived === true) {
        if (body.status !== "Delivered" || !cashOrder)
          return fail(
            409,
            "Cash can only be recorded when delivering an unpaid cash or manual order.",
          );
        o.paymentStatus = "Paid";
        o.cashReceivedAt = new Date().toISOString();
        o.cashReceivedBy = user.email;
      }
      db.exec("BEGIN IMMEDIATE");
      try {
        if (body.status === "Cancelled") {
          for (const l of o.items) {
            const product = products().find((p) => p.id === l.productId);
            if (product) {
              product.stock += l.quantity;
              saveProduct(product);
            }
          }
        }
        if (body.status === "Cancelled" && o.paymentStatus === "Paid")
          o.paymentStatus = "RefundRequired";
        o.status = body.status;
        db.prepare("UPDATE orders SET data=? WHERE id=?").run(
          JSON.stringify(o),
          id,
        );
        db.exec("COMMIT");
        return reply(200, o);
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    }
    if (/^\/admin\/orders\/[0-9a-f-]+\/restock$/.test(p) && method === "PUT") {
      // Returned parcels go back into stock only when an admin has checked the items.
      const id = p.split("/")[3];
      const row = db.prepare("SELECT data FROM orders WHERE id=?").get(id);
      if (!row) return fail(404, "Order not found.");
      const o = JSON.parse(row.data);
      if (o.status !== "Returned" || o.restockedAt)
        return fail(409, "Only a returned order can go back into stock, and only once.");
      db.exec("BEGIN IMMEDIATE");
      try {
        for (const l of o.items) {
          const product = products().find((x) => x.id === l.productId);
          if (product) saveProduct({ ...product, stock: product.stock + l.quantity });
        }
        o.restockedAt = new Date().toISOString();
        db.prepare("UPDATE orders SET data=? WHERE id=?").run(JSON.stringify(o), id);
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      return reply(200, publicOrder(o));
    }
    if (/^\/admin\/orders\/[0-9a-f-]+\/cash-received$/.test(p) && method === "PUT") {
      const id = p.split("/")[3];
      const row = db.prepare("SELECT data FROM orders WHERE id=?").get(id);
      if (!row) return fail(404, "Order not found.");
      const o = JSON.parse(row.data);
      if (
        o.status !== "Delivered" ||
        !["cod", "manual"].includes(o.paymentMode || "manual") ||
        o.paymentStatus !== "Unpaid"
      )
        return fail(
          409,
          "Only delivered, unpaid cash or manual orders can be marked as cash received.",
        );
      o.paymentStatus = "Paid";
      o.cashReceivedAt = new Date().toISOString();
      o.cashReceivedBy = user.email;
      db.prepare("UPDATE orders SET data=? WHERE id=?").run(JSON.stringify(o), id);
      return reply(200, o);
    }
    if (p === "/admin/settings" && method === "PUT") {
      if (
        typeof body.acceptManualOrders !== "boolean" ||
        !Number.isFinite(body.shippingFee) ||
        body.shippingFee < 0 ||
        !Number.isFinite(body.freeShippingThreshold) ||
        body.freeShippingThreshold < 0 ||
        (body.whatsApp && !/^91[6-9]\d{9}$/.test(body.whatsApp))
      )
        return fail(400, "Invalid store configuration.");
      if (body.contentJson) {
        try {
          const c = JSON.parse(body.contentJson);
          if (
            typeof c !== "object" ||
            Array.isArray(c) ||
            !c ||
            body.contentJson.length > 40000
          )
            return fail(400, "Invalid store content.");
        } catch {
          return fail(400, "Invalid store content.");
        }
      }
      const s = {
        id: 1,
        whatsApp: String(body.whatsApp || ""),
        supportEmail: String(body.supportEmail || ""),
        shippingFee: body.shippingFee,
        freeShippingThreshold: body.freeShippingThreshold,
        acceptManualOrders: body.acceptManualOrders,
        contentJson:
          typeof body.contentJson === "string" ? body.contentJson : "{}",
      };
      db.prepare("UPDATE settings SET data=? WHERE id=1").run(
        JSON.stringify(s),
      );
      return reply(200, s);
    }
    if (p.startsWith("/payments"))
      return fail(503, "Payment gateway disabled. No payment was collected.");
    return fail(404, "Endpoint not found.");
  } catch (e) {
    console.error("Request failed:", e.code || e.name);
    return fail(500, "The request could not be completed. Please try again.");
  }
});
server.listen(port, host, () =>
  console.log(
    `ZOUBA local development API: http://${host}:${port} (SQLite fallback, not production)` +
      (staticDir ? ` · serving storefront from ${staticDir}` : ""),
  ),
);
