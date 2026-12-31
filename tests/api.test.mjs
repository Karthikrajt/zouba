import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createSign, generateKeyPairSync, randomUUID } from "node:crypto";
import http from "node:http";
import { DatabaseSync } from "node:sqlite";
process.chdir(fileURLToPath(new URL("..", import.meta.url)));
// Stands in for Google's published signing keys, so Google sign-in tests never contact Google.
const google = generateKeyPairSync("rsa", { modulusLength: 2048 });
const certs = http.createServer((_, res) =>
  res.end(JSON.stringify({ keys: [{ ...google.publicKey.export({ format: "jwk" }), kid: "test", alg: "RS256" }] })),
);
await new Promise((r) => certs.listen(5088, "127.0.0.1", r));
const GOOGLE_CLIENT = "1234567890-abcdefgh12345678.apps.googleusercontent.com";
const googleToken = (claims) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = b64({ alg: "RS256", kid: "test" }) + "." +
    b64({ iss: "https://accounts.google.com", aud: GOOGLE_CLIENT, email_verified: true, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 600, ...claims });
  return head + "." + createSign("RSA-SHA256").update(head).sign(google.privateKey).toString("base64url");
};
// Stands in for Delhivery: it refuses PIN 999999 and books everything else.
const delhivery = http.createServer((q, res) => {
  const u = new URL(q.url, "http://x");
  const pin = u.searchParams.get("filter_codes");
  res.end(
    JSON.stringify(
      pin
        ? { delivery_codes: pin === "999999" ? [] : [{ postal_code: { pin: Number(pin), pre_paid: "Y" } }] }
        : u.pathname.endsWith("create.json")
          ? { packages: [{ status: "Success", waybill: "1490815210001" }] }
          : u.pathname.includes("packages/json")
            ? { ShipmentData: [{ Shipment: { AWB: "1490815210001", Status: { Status: "RTO", StatusType: "DL" } } }] }
            : { status: true },
    ),
  );
});
await new Promise((r) => delhivery.listen(5086, "127.0.0.1", r));
const dir = mkdtempSync(path.join(os.tmpdir(), "zouba-test-"));
const env = {
  ...process.env,
  ZOUBA_DEV_DB: path.join(dir, "test.sqlite"),
  PORT: "5089",
  // Lets the cash tests send their extra orders from a separate forwarded address.
  ZOUBA_TRUST_PROXY: "1",
  ZOUBA_GOOGLE_CERTS_URL: "http://127.0.0.1:5088/certs",
  ZOUBA_DELHIVERY_URL: "http://127.0.0.1:5086",
  ZOUBA_ADMIN_EMAIL: "admin@example.test",
  ZOUBA_ADMIN_PASSWORD: randomUUID() + randomUUID(),
};
const setup = spawnSync(
  process.execPath,
  ["tools/dev-api.mjs", "--create-admin"],
  { env, encoding: "utf8" },
);
assert.equal(setup.status, 0, setup.stderr);
const child = spawn(process.execPath, ["tools/dev-api.mjs"], {
  env,
  stdio: ["ignore", "pipe", "pipe"],
});
let ready = false;
for (let i = 0; i < 80; i++) {
  try {
    const r = await fetch("http://127.0.0.1:5089/api/health");
    if (r.ok) {
      ready = true;
      break;
    }
  } catch {}
  await new Promise((r) => setTimeout(r, 100));
}
assert.ok(ready, "API starts");
let customerCookie = "",
  adminCookie = "",
  order;
const email = "customer@example.test",
  password = randomUUID();
async function req(
  p,
  { method = "GET", body, cookie = "", headers = {} } = {},
) {
  const r = await fetch("http://127.0.0.1:5089/api" + p, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Zouba-Request": "1",
      Cookie: cookie,
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: r.status,
    data: await r.json(),
    cookie: r.headers.get("set-cookie")?.split(";")[0] || "",
  };
}
await test("public catalogue, search, category, prices, sorting and pagination", async () => {
  const r = await req("/products");
  assert.equal(r.status, 200);
  assert.equal(r.data.total, 12);
  assert.ok(r.data.items.every((x) => x.isDemo));
  assert.equal((await req("/products?search=DEMO-001")).data.total, 1);
  assert.equal((await req("/products?category=Rings")).data.total, 1);
  const sorted = (
    await req("/products?min=800&max=1300&sort=price-asc&pageSize=2")
  ).data;
  assert.equal(sorted.items.length, 2);
  assert.ok(sorted.items[0].price <= sorted.items[1].price);
  assert.equal((await req("/products?offers=1")).data.total, 0);
  assert.equal((await req("/products/999")).status, 404);
  assert.equal((await req("/products?search=nomatch")).data.total, 0);
});
await test("admin APIs reject unauthenticated visitors", async () => {
  assert.equal((await req("/admin/products")).status, 401);
  assert.equal((await req("/admin/orders")).status, 401);
  assert.equal((await req("/orders")).status, 401);
});
await test("registration validation and hashed-password sign-in", async () => {
  assert.equal(
    (
      await req("/auth/register", {
        method: "POST",
        body: { email, name: "Test", password: "short" },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await req("/auth/register", {
        method: "POST",
        body: { email, name: "Test Customer", password },
      })
    ).status,
    200,
  );
  const r = await req("/auth/login", {
    method: "POST",
    body: { email, password },
  });
  assert.equal(r.status, 200);
  customerCookie = r.cookie;
  assert.equal(r.data.role, "Customer");
  assert.ok(!("hash" in r.data));
  assert.equal(
    (await req("/admin/products", { cookie: customerCookie })).status,
    403,
  );
  assert.equal(
    (await req("/auth/me", { cookie: customerCookie })).data.email,
    email,
  );
});
await test("admin login and manual-order setup", async () => {
  const r = await req("/auth/login", {
    method: "POST",
    body: { email: env.ZOUBA_ADMIN_EMAIL, password: env.ZOUBA_ADMIN_PASSWORD },
  });
  assert.equal(r.status, 200);
  adminCookie = r.cookie;
  assert.equal(
    (
      await req("/admin/settings", {
        method: "PUT",
        cookie: adminCookie,
        body: {
          shippingFee: 50,
          freeShippingThreshold: 999,
          whatsApp: "",
          supportEmail: "",
          acceptManualOrders: true,
        },
      })
    ).status,
    200,
  );
});
const checkout = {
  name: "Test Customer",
  email,
  phone: "9876543210",
  address: "123 Test Street",
  city: "Chennai",
  state: "Tamil Nadu",
  pin: "600001",
  items: [{ productId: 1, quantity: 1 }],
  requestId: randomUUID(),
};
await test("invalid Indian checkout is rejected", async () => {
  assert.equal(
    (
      await req("/orders", {
        method: "POST",
        cookie: customerCookie,
        body: { ...checkout, pin: "123" },
      })
    ).status,
    400,
  );
});
await test("insufficient stock is rejected without modifying inventory", async () => {
  assert.equal(
    (
      await req("/orders", {
        method: "POST",
        cookie: customerCookie,
        body: {
          ...checkout,
          requestId: randomUUID(),
          items: [{ productId: 1, quantity: 11 }],
        },
      })
    ).status,
    409,
  );
  assert.equal((await req("/products/1")).data.stock, 10);
});
await test("order uses server pricing, stays unpaid and is idempotent", async () => {
  const r = await req("/orders", {
    method: "POST",
    cookie: customerCookie,
    body: { ...checkout, total: 1, paymentStatus: "Paid" },
  });
  assert.equal(r.status, 200);
  order = r.data;
  assert.equal(order.total, 949);
  assert.equal(order.paymentStatus, "Unpaid");
  assert.equal((await req("/products/1")).data.stock, 9);
  const duplicate = await req("/orders", {
    method: "POST",
    cookie: customerCookie,
    body: checkout,
  });
  assert.equal(duplicate.data.id, order.id);
  assert.equal((await req("/products/1")).data.stock, 9);
  assert.equal(
    (await req("/orders", { cookie: customerCookie })).data.length,
    1,
  );
});
await test("order cancellation restores stock once, paid revenue excludes manual orders", async () => {
  const endpoint = "/admin/orders/" + order.id + "/status";
  assert.equal(
    (
      await req(endpoint, {
        method: "PUT",
        cookie: adminCookie,
        body: { status: "Cancelled" },
      })
    ).status,
    200,
  );
  assert.equal((await req("/products/1")).data.stock, 10);
  assert.equal(
    (
      await req(endpoint, {
        method: "PUT",
        cookie: adminCookie,
        body: { status: "Cancelled" },
      })
    ).status,
    409,
  );
  assert.equal(
    (await req("/admin/overview", { cookie: adminCookie })).data.paidSales,
    0,
  );
});
await test("product administration validates, saves and archives", async () => {
  const p = (await req("/products/1")).data;
  assert.equal(
    (
      await req("/admin/products/1", {
        method: "PUT",
        cookie: adminCookie,
        body: { ...p, price: -1 },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await req("/admin/products/1", {
        method: "PUT",
        cookie: adminCookie,
        body: { ...p, image: "https://untrusted.test/a.jpg" },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await req("/admin/products/1", {
        method: "PUT",
        cookie: adminCookie,
        body: { ...p, active: false },
      })
    ).status,
    200,
  );
  assert.equal((await req("/products/1")).status, 404);
});
await test("offers filter lists only sale pieces, biggest discount first", async () => {
  const originals = [];
  for (const [id, rate] of [[2, 0.9], [4, 0.5], [5, 0.7]]) {
    const p = (await req("/products/" + id)).data;
    originals.push(p);
    const saved = await req("/admin/products/" + id, {
      method: "PUT",
      cookie: adminCookie,
      body: { ...p, salePrice: Math.round(p.price * rate) },
    });
    assert.equal(saved.status, 200);
  }
  const offers = (await req("/products?offers=1&sort=discount")).data;
  assert.equal(offers.total, 3);
  assert.deepEqual(offers.items.map((x) => x.id), [4, 5, 2]);
  for (const p of originals)
    await req("/admin/products/" + p.id, { method: "PUT", cookie: adminCookie, body: p });
});
await test("category rename updates catalogue filters", async () => {
  const r = await req("/admin/categories", {
    method: "PUT",
    cookie: adminCookie,
    body: { from: "Rings", to: "Statement rings" },
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.updated, 1);
  assert.equal(
    (await req("/products?category=Statement%20rings")).data.total,
    1,
  );
});
await test("cross-origin mutations denied and payment endpoint fails closed", async () => {
  assert.equal(
    (
      await req("/admin/settings", {
        method: "PUT",
        cookie: adminCookie,
        headers: { Origin: "https://evil.test" },
        body: {},
      })
    ).status,
    403,
  );
  assert.equal((await req("/payments/options")).data.enabled, false);
});

await test("payment configuration is admin-only, masked and environment-checked", async () => {
  assert.equal((await req("/admin/payments")).status, 401);
  assert.equal(
    (await req("/admin/payments", { cookie: customerCookie })).status,
    403,
  );
  const r = await req("/admin/payments", {
    method: "PUT",
    cookie: adminCookie,
    body: {
      enabled: false,
      codEnabled: true,
      mode: "test",
      testKeyId: "rzp_test_fixture",
      testKeySecret: "fixture-only-secret",
      testWebhookSecret: "fixture-hook-secret",
    },
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.testKeySecretConfigured, true);
  assert.ok(!JSON.stringify(r.data).includes("fixture-only-secret"));
  assert.equal(
    (
      await req("/admin/payments", {
        method: "PUT",
        cookie: adminCookie,
        body: { enabled: true, codEnabled: true, mode: "live" },
      })
    ).status,
    400,
  );
  const publicSettings = await req("/payments/options");
  assert.ok(!JSON.stringify(publicSettings.data).includes("fixture"));
  assert.equal(publicSettings.data.codEnabled, true);
});
await test("Cash on Delivery order stays unpaid; customer cannot enable unconfigured Razorpay", async () => {
  const r = await req("/orders", {
    method: "POST",
    cookie: customerCookie,
    body: {
      ...checkout,
      requestId: randomUUID(),
      paymentMode: "cod",
      items: [{ productId: 2, quantity: 1 }],
    },
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.paymentMode, "cod");
  assert.equal(r.data.paymentStatus, "Unpaid");
  assert.equal(
    (
      await req("/orders", {
        method: "POST",
        cookie: customerCookie,
        body: {
          ...checkout,
          requestId: randomUUID(),
          paymentMode: "razorpay",
          items: [{ productId: 2, quantity: 1 }],
        },
      })
    ).status,
    409,
  );
});
const upload = (bytes, cookie = adminCookie) =>
  fetch("http://127.0.0.1:5089/api/admin/uploads", {
    method: "POST",
    headers: { "X-Zouba-Request": "1", Cookie: cookie, "Content-Type": "application/octet-stream" },
    body: bytes,
  }).then(async (r) => ({ status: r.status, data: await r.json() }));
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 1),
]);
const mp4 = Buffer.concat([Buffer.from("\0\0\0\x18ftypmp42", "latin1"), Buffer.alloc(64)]);
let uploadedImage = "",
  uploadedVideo = "";
await test("uploads are admin-only, type-checked by content and served safely", async () => {
  assert.equal((await upload(png, "")).status, 401);
  assert.equal((await upload(png, customerCookie)).status, 403);
  // An HTML page renamed to look like an image is refused by its bytes.
  assert.equal((await upload(Buffer.from("<html><script>alert(1)</script></html>"))).status, 415);
  assert.equal((await upload(Buffer.alloc(0))).status, 400);
  const big = Buffer.concat([png, Buffer.alloc(10 * 1024 * 1024)]);
  assert.equal((await upload(big)).status, 413);
  const img = await upload(png);
  assert.equal(img.status, 200);
  assert.match(img.data.path, /^\/uploads\/[a-f0-9]{32}\.png$/);
  assert.equal(img.data.kind, "image");
  uploadedImage = img.data.path;
  const vid = await upload(mp4);
  assert.equal(vid.status, 200);
  assert.equal(vid.data.kind, "video");
  uploadedVideo = vid.data.path;
  const served = await fetch("http://127.0.0.1:5089" + uploadedImage);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get("content-type"), "image/png");
  assert.equal(served.headers.get("x-content-type-options"), "nosniff");
  assert.equal(Buffer.from(await served.arrayBuffer()).length, png.length);
  const part = await fetch("http://127.0.0.1:5089" + uploadedVideo, { headers: { Range: "bytes=0-7" } });
  assert.equal(part.status, 206);
  assert.equal(Buffer.from(await part.arrayBuffer()).length, 8);
  assert.equal((await fetch("http://127.0.0.1:5089/uploads/../test.sqlite")).status, 404);
});
await test("categories are managed records with SKU prefixes", async () => {
  assert.equal((await req("/admin/categories")).status, 401);
  const list = await req("/admin/categories", { cookie: adminCookie });
  assert.equal(list.status, 200);
  const earrings = list.data.find((c) => c.name === "Earrings");
  assert.equal(earrings.prefix, "EAR");
  assert.ok(earrings.products >= 1);
  const created = await req("/admin/categories", {
    method: "POST",
    cookie: adminCookie,
    body: { name: "Anklets", image: uploadedImage },
  });
  assert.equal(created.status, 200);
  assert.equal(created.data.prefix, "ANK");
  assert.equal(
    (await req("/admin/categories", { method: "POST", cookie: adminCookie, body: { name: "anklets" } })).status,
    409,
  );
  assert.equal(
    (await req("/admin/categories", { method: "POST", cookie: adminCookie, body: { name: "Toe rings", prefix: "ANK" } })).status,
    409,
  );
  // Empty categories stay off the storefront until a product uses them.
  assert.ok(!(await req("/categories")).data.includes("Anklets"));
  const p = (await req("/products/3")).data;
  assert.equal(
    (await req("/admin/products/3", { method: "PUT", cookie: adminCookie, body: { ...p, category: "Unknown" } })).status,
    400,
  );
  // Uploaded media: the main image must be a picture; the gallery may hold videos.
  assert.equal(
    (await req("/admin/products/3", { method: "PUT", cookie: adminCookie, body: { ...p, image: uploadedVideo } })).status,
    400,
  );
  const saved = await req("/admin/products/3", {
    method: "PUT",
    cookie: adminCookie,
    body: { ...p, category: "Anklets", image: uploadedImage, gallery: uploadedImage + "|" + uploadedVideo },
  });
  assert.equal(saved.status, 200);
  assert.ok((await req("/categories")).data.includes("Anklets"));
  assert.equal(
    (await req("/admin/categories/Anklets", { method: "DELETE", cookie: adminCookie })).status,
    409,
  );
  await req("/admin/categories", { method: "POST", cookie: adminCookie, body: { name: "Temporary" } });
  assert.equal(
    (await req("/admin/categories/Temporary", { method: "DELETE", cookie: adminCookie })).status,
    200,
  );
});
await test("customers list is admin-only and never exposes credentials", async () => {
  assert.equal((await req("/admin/customers")).status, 401);
  assert.equal((await req("/admin/customers", { cookie: customerCookie })).status, 403);
  const r = await req("/admin/customers", { cookie: adminCookie });
  assert.equal(r.status, 200);
  const c = r.data.find((x) => x.email === email);
  assert.ok(c.orders >= 1);
  assert.equal(c.phone, "9876543210");
  assert.ok(!r.data.some((x) => "hash" in x || "salt" in x || "role" in x));
});
await test("cash received is recorded on delivery or afterwards, only for cash orders", async () => {
  const place = () =>
    req("/orders", {
      method: "POST",
      cookie: customerCookie,
      // A separate client address, so these orders do not hit the per-address rate limit.
      headers: { "X-Forwarded-For": "203.0.113.9" },
      body: { ...checkout, requestId: randomUUID(), paymentMode: "cod", items: [{ productId: 5, quantity: 1 }] },
    }).then((r) => r.data);
  const move = (id, status, extra = {}) =>
    req(`/admin/orders/${id}/status`, { method: "PUT", cookie: adminCookie, body: { status, ...extra } });
  const before = (await req("/admin/overview", { cookie: adminCookie })).data.paidSales;
  const a = await place();
  assert.equal((await move(a.id, "Confirmed", { cashReceived: true })).status, 409);
  for (const s of ["Confirmed", "Processing", "Shipped"]) assert.equal((await move(a.id, s)).status, 200);
  const delivered = await move(a.id, "Delivered", { cashReceived: true });
  assert.equal(delivered.status, 200);
  assert.equal(delivered.data.paymentStatus, "Paid");
  assert.ok(delivered.data.cashReceivedAt);
  assert.equal(delivered.data.cashReceivedBy, env.ZOUBA_ADMIN_EMAIL);
  const after = (await req("/admin/overview", { cookie: adminCookie })).data.paidSales;
  assert.equal(after, before + a.total);
  const b = await place();
  for (const s of ["Confirmed", "Processing", "Shipped", "Delivered"]) await move(b.id, s);
  const cashPath = `/admin/orders/${b.id}/cash-received`;
  assert.equal((await req(cashPath, { method: "PUT", cookie: customerCookie })).status, 403);
  const later = await req(cashPath, { method: "PUT", cookie: adminCookie });
  assert.equal(later.status, 200);
  assert.equal(later.data.paymentStatus, "Paid");
  assert.equal((await req(cashPath, { method: "PUT", cookie: adminCookie })).status, 409);
});
await test("guests can order without an account, proving ownership with their key", async () => {
  const guestKey = randomUUID();
  const order = { ...checkout, email: "Guest.Buyer@example.test", requestId: randomUUID(), paymentMode: "cod", items: [{ productId: 6, quantity: 1 }] };
  const ip = { "X-Forwarded-For": "203.0.113.20" };
  assert.equal((await req("/orders", { method: "POST", headers: ip, body: order })).status, 400, "guest key required");
  const placed = await req("/orders", { method: "POST", headers: ip, body: { ...order, guestKey } });
  assert.equal(placed.status, 200);
  assert.equal(placed.data.customerId, null);
  assert.equal(placed.data.guest, true);
  assert.ok(!("guestKeyHash" in placed.data), "key hash never leaves the server");
  const retry = await req("/orders", { method: "POST", headers: ip, body: { ...order, guestKey } });
  assert.equal(retry.data.id, placed.data.id, "same request and key: same order");
  assert.equal((await req("/orders", { method: "POST", headers: ip, body: { ...order, guestKey: randomUUID() } })).status, 409);
  assert.equal((await req("/orders")).status, 401, "order history still needs an account");
  const customers = (await req("/admin/customers", { cookie: adminCookie })).data;
  const guest = customers.find((c) => c.id === "guest:guest.buyer@example.test");
  assert.equal(guest.guest, true);
  assert.equal(guest.orders, 1);
  const adminOrders = (await req("/admin/orders", { cookie: adminCookie })).data;
  assert.ok(!adminOrders.some((o) => "guestKeyHash" in o || "tracking" in o));
});
await test("uploads keep small and catalogue copies, and fall back to the original", async () => {
  const hex = /\/uploads\/([a-f0-9]{32})\.png$/.exec(uploadedImage)[1];
  const upTo = (query, bytes) =>
    fetch("http://127.0.0.1:5089/api/admin/uploads" + query, {
      method: "POST",
      headers: { "X-Zouba-Request": "1", Cookie: adminCookie },
      body: bytes,
    }).then(async (r) => ({ status: r.status, data: await r.json() }));
  const small = await upTo(`?of=${hex}`, png);
  assert.equal(small.data.path, `/uploads/${hex}-sm.png`);
  assert.equal((await upTo(`?of=${hex}&variant=feed`, png)).data.path, `/uploads/${hex}-feed.png`);
  assert.equal((await upTo(`?of=${hex}&variant=feed`, mp4)).status, 415, "catalogue copies must be JPG/PNG");
  assert.equal((await upTo(`?of=${"0".repeat(32)}`, png)).status, 400, "unknown original");
  // An upload without a small copy still answers its "-sm" address with the original.
  const plain = (await upload(png)).data.path;
  const fallback = await fetch("http://127.0.0.1:5089" + plain.replace(".png", "-sm.png"));
  assert.equal(fallback.status, 200);
  assert.equal(Buffer.from(await fallback.arrayBuffer()).length, png.length);
  assert.doesNotMatch(fallback.headers.get("cache-control"), /immutable/);
  // A heavy photo is listed for Studio until it has a JPEG copy, which then stands in for it.
  const big = (await upload(Buffer.concat([png, Buffer.alloc(700 * 1024)]))).data.path;
  assert.equal((await req("/admin/uploads/heavy")).status, 401);
  assert.deepEqual((await req("/admin/uploads/heavy", { cookie: adminCookie })).data, [big]);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60)]);
  await upTo(`?of=${big.slice(9, 41)}&variant=feed`, jpeg);
  assert.deepEqual((await req("/admin/uploads/heavy", { cookie: adminCookie })).data, []);
  for (const v of ["-sm", "-lg"]) {
    const light = await fetch("http://127.0.0.1:5089" + big.replace(".png", v + ".png?v=2"));
    assert.equal(light.headers.get("content-type"), "image/jpeg");
    assert.equal(Buffer.from(await light.arrayBuffer()).length, jpeg.length);
  }
  assert.ok((await (await fetch("http://127.0.0.1:5089" + big)).arrayBuffer()).byteLength > 700 * 1024);
});
await test("Meta catalogue feed lists active products in Meta's CSV format", async () => {
  const get = () =>
    fetch("http://127.0.0.1:5089/api/feeds/meta-catalog.csv").then(async (r) => ({
      type: r.headers.get("content-type"),
      rows: (await r.text()).trim().split("\r\n"),
    }));
  const empty = await get();
  assert.match(empty.type, /^text\/csv/);
  assert.match(empty.rows[0], /^"id","title","description","availability","condition","price"/);
  assert.equal(empty.rows.length, 1, "demo products are left out by default");
  assert.equal(
    (await req("/admin/marketing", { method: "PUT", cookie: adminCookie, body: { pixelId: "", includeDemoInFeed: true } })).status,
    200,
  );
  const full = await get();
  assert.ok(full.rows.length > 5);
  const ruby = full.rows.find((r) => r.startsWith('"DEMO-002"'));
  assert.match(ruby, /"1499\.00 INR"/);
  assert.match(ruby, /"http:\/\/127\.0\.0\.1:5089\/#\/product\/2"/);
  assert.match(ruby, /\/assets\/product-2-feed\.jpg"/, "Meta gets JPEG, not WebP");
  assert.match(ruby, /"in stock"/);
  const xml = await fetch("http://127.0.0.1:5089/api/feeds/meta-catalog.xml");
  assert.match(xml.headers.get("content-type"), /^application\/xml/);
  const items = (await xml.text()).match(/<item>[\s\S]*?<\/item>/g);
  assert.equal(items.length, full.rows.length - 1, "XML and CSV list the same products");
  assert.ok(items.some((i) => i.includes("<g:id>DEMO-002</g:id>") && i.includes("/assets/product-2-feed.jpg<")));
  await req("/admin/marketing", { method: "PUT", cookie: adminCookie, body: { pixelId: "", includeDemoInFeed: false } });
});
await test("marketing settings are admin-only, validated and never return the token", async () => {
  assert.equal((await req("/admin/marketing")).status, 401);
  assert.equal((await req("/admin/marketing", { cookie: customerCookie })).status, 403);
  const bad = await req("/admin/marketing", { method: "PUT", cookie: adminCookie, body: { pixelId: "abc", includeDemoInFeed: false } });
  assert.equal(bad.status, 400);
  const saved = await req("/admin/marketing", {
    method: "PUT",
    cookie: adminCookie,
    body: { pixelId: "123456789012345", accessToken: "EAAB-secret-fixture", testEventCode: "TEST123", includeDemoInFeed: false },
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.tokenConfigured, true);
  assert.ok(!JSON.stringify(saved.data).includes("secret-fixture"));
  const kept = await req("/admin/marketing", { method: "PUT", cookie: adminCookie, body: { pixelId: "123456789012345", accessToken: "", includeDemoInFeed: false } });
  assert.equal(kept.data.tokenConfigured, true, "blank keeps the saved token");
  assert.deepEqual((await req("/marketing/config")).data, { pixelId: "123456789012345", gaId: "" });
  // Remove the token before tracking checks, so the tests never contact Meta.
  const cleared = await req("/admin/marketing", { method: "PUT", cookie: adminCookie, body: { pixelId: "123456789012345", clearToken: true, includeDemoInFeed: false } });
  assert.equal(cleared.data.tokenConfigured, false);
  // Browser events need the shopper's consent and a known event name.
  const event = { event: "ViewContent", eventId: randomUUID(), url: "http://127.0.0.1:5089/#/product/2" };
  assert.equal((await req("/track", { method: "POST", body: event })).status, 400);
  assert.equal((await req("/track", { method: "POST", body: { ...event, consent: true, event: "Purchase" } })).status, 400);
  assert.equal((await req("/track", { method: "POST", body: { ...event, consent: true } })).status, 202);
  await req("/admin/marketing", { method: "PUT", cookie: adminCookie, body: { pixelId: "", includeDemoInFeed: false } });
});

await test("Google Analytics measurement ID is validated, public and kept by older clients", async () => {
  const base = { pixelId: "", includeDemoInFeed: false };
  assert.equal((await req("/admin/marketing", { method: "PUT", cookie: adminCookie, body: { ...base, gaId: "UA-1234-1" } })).status, 400);
  const saved = await req("/admin/marketing", { method: "PUT", cookie: adminCookie, body: { ...base, gaId: " g-ab12cd34ef " } });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.gaId, "G-AB12CD34EF");
  assert.deepEqual((await req("/marketing/config")).data, { pixelId: "", gaId: "G-AB12CD34EF" });
  // A save without the field (an older Studio) keeps it.
  await req("/admin/marketing", { method: "PUT", cookie: adminCookie, body: base });
  assert.equal((await req("/marketing/config")).data.gaId, "G-AB12CD34EF");
  await req("/admin/marketing", { method: "PUT", cookie: adminCookie, body: { ...base, gaId: "" } });
  assert.equal((await req("/marketing/config")).data.gaId, "");
});
await test("user management: admin-only, never leaks hashes, and keeps an administrator", async () => {
  const ip = { "X-Forwarded-For": "10.9.9.9" };
  assert.equal((await req("/admin/users")).status, 401);
  assert.equal((await req("/admin/users", { cookie: customerCookie })).status, 403);
  const list = await req("/admin/users", { cookie: adminCookie });
  assert.equal(list.status, 200);
  assert.ok(!/"(hash|salt)"/.test(JSON.stringify(list.data)));
  const me = list.data.find((u) => u.you);
  assert.equal(me.email, "admin@example.test");
  assert.equal(me.role, "Admin");
  assert.ok(list.data.some((u) => u.email === email && u.role === "Customer"));

  // Adding: validation, password length by role, duplicates.
  const staffPassword = randomUUID();
  const add = (body) => req("/admin/users", { method: "POST", cookie: adminCookie, body });
  assert.equal((await add({ name: "Staff", email: "bad", role: "Admin", password: staffPassword })).status, 400);
  assert.equal((await add({ name: "Staff", email: "staff@example.test", role: "Owner", password: staffPassword })).status, 400);
  assert.equal((await add({ name: "Staff", email: "staff@example.test", role: "Admin", password: "thirteen-char" })).status, 400);
  const staff = await add({ name: "Staff", email: "Staff@Example.test", role: "Admin", password: staffPassword });
  assert.equal(staff.status, 200);
  assert.equal(staff.data.email, "staff@example.test");
  assert.equal((await add({ name: "Again", email: "staff@example.test", role: "Customer", password: staffPassword })).status, 409);

  // The new administrator can sign in and open Studio.
  const login = await req("/auth/login", { method: "POST", headers: ip, body: { email: "staff@example.test", password: staffPassword } });
  assert.equal(login.status, 200);
  assert.equal((await req("/admin/users", { cookie: login.cookie })).status, 200);

  // Safeguards: not your own access; at least one active administrator.
  const put = (id, body, cookie = adminCookie) => req("/admin/users/" + id, { method: "PUT", cookie, body });
  assert.equal((await put(me.id, { disabled: true })).status, 400);
  assert.equal((await put(me.id, { role: "Customer" })).status, 400);
  assert.equal((await put(me.id, { name: "Owner" })).data.name, "Owner", "renaming yourself is fine");
  assert.equal((await put(randomUUID(), { name: "x" })).status, 404);

  // Turning an account off signs it out and blocks sign-in; turning it on restores it.
  assert.equal((await put(staff.data.id, { disabled: true })).data.disabled, true);
  assert.equal((await req("/admin/users", { cookie: login.cookie })).status, 401, "signed out");
  const blocked = await req("/auth/login", { method: "POST", headers: ip, body: { email: "staff@example.test", password: staffPassword } });
  assert.equal(blocked.status, 403);
  assert.equal((await put(staff.data.id, { disabled: false })).data.disabled, false);

  // Demoting to customer removes Studio access.
  const again = await req("/auth/login", { method: "POST", headers: ip, body: { email: "staff@example.test", password: staffPassword } });
  assert.equal((await put(staff.data.id, { role: "Customer" })).data.role, "Customer");
  assert.equal((await req("/auth/me", { cookie: again.cookie })).status, 401, "role change signs out");
  const asCustomer = await req("/auth/login", { method: "POST", headers: ip, body: { email: "staff@example.test", password: staffPassword } });
  assert.equal((await req("/admin/users", { cookie: asCustomer.cookie })).status, 403);

  // Setting a password: length by role, and the old one stops working.
  const pw = (id, password) => req("/admin/users/" + id + "/password", { method: "PUT", cookie: adminCookie, body: { password } });
  assert.equal((await pw(staff.data.id, "short")).status, 400);
  const fresh = randomUUID();
  assert.equal((await pw(staff.data.id, fresh)).status, 200);
  assert.equal((await req("/auth/me", { cookie: asCustomer.cookie })).status, 401);
  assert.equal((await req("/auth/login", { method: "POST", headers: ip, body: { email: "staff@example.test", password: staffPassword } })).status, 401);
  assert.equal((await req("/auth/login", { method: "POST", headers: ip, body: { email: "staff@example.test", password: fresh } })).status, 200);
  // Setting your own password keeps you signed in.
  const adminPassword = randomUUID() + "x";
  assert.equal((await pw(me.id, adminPassword)).status, 200);
  assert.equal((await req("/admin/users", { cookie: adminCookie })).status, 200);

  // The last active administrator can't be removed by another administrator either.
  const second = await add({ name: "Second", email: "second@example.test", role: "Admin", password: staffPassword });
  const secondLogin = await req("/auth/login", { method: "POST", headers: ip, body: { email: "second@example.test", password: staffPassword } });
  assert.equal((await put(me.id, { disabled: true }, secondLogin.cookie)).status, 200, "another admin remains");
  assert.equal((await put(second.data.id, { disabled: true }, secondLogin.cookie)).status, 400, "not yourself");
  assert.equal((await put(me.id, { disabled: false }, secondLogin.cookie)).status, 200);
  // Turning the account off signed it out; sign back in for any later checks.
  adminCookie = (await req("/auth/login", { method: "POST", headers: ip, body: { email: "admin@example.test", password: adminPassword } })).cookie;
  assert.equal((await put(second.data.id, { role: "Customer" })).status, 200);
});

await test("Google sign-in: off by default, creates customers, links existing accounts", async () => {
  const ip = { "X-Forwarded-For": "10.8.8.8" };
  const google = (claims) => req("/auth/google", { method: "POST", headers: ip, body: { credential: googleToken(claims) } });
  assert.deepEqual((await req("/auth/options")).data, { googleClientId: "" });
  assert.equal((await google({ sub: "g-1", email: "new@gmail.com" })).status, 404, "off until configured");

  const setId = (googleClientId, cookie = adminCookie) => req("/admin/sign-in", { method: "PUT", cookie, body: { googleClientId } });
  assert.equal((await setId(GOOGLE_CLIENT, customerCookie)).status, 403);
  assert.equal((await setId("not-a-client-id")).status, 400);
  assert.equal((await setId(GOOGLE_CLIENT)).status, 200);
  assert.deepEqual((await req("/auth/options")).data, { googleClientId: GOOGLE_CLIENT });

  // A new Google user becomes a customer and is signed in.
  const fresh = await google({ sub: "g-1", email: "New.Shopper@gmail.com", name: "New Shopper" });
  assert.equal(fresh.status, 200);
  assert.deepEqual(fresh.data, { name: "New Shopper", email: "new.shopper@gmail.com", role: "Customer" });
  assert.equal((await req("/auth/me", { cookie: fresh.cookie })).data.email, "new.shopper@gmail.com");
  assert.equal((await req("/admin/users", { cookie: fresh.cookie })).status, 403);
  // Signing in again finds the same account.
  assert.equal((await google({ sub: "g-1", email: "new.shopper@gmail.com" })).status, 200);

  // An existing password account with the same email is linked, keeping its role and name.
  const linked = await google({ sub: "g-2", email, name: "Someone Else" });
  assert.equal(linked.status, 200);
  assert.equal(linked.data.email, email);
  assert.notEqual(linked.data.name, "Someone Else");
  const users = (await req("/admin/users", { cookie: adminCookie })).data;
  assert.equal(users.find((u) => u.email === email).google, true);
  // ...but a different Google account claiming that email later is refused.
  assert.equal((await google({ sub: "g-3", email })).status, 401);

  // Bad tokens, unverified emails and turned-off accounts are refused.
  assert.equal((await req("/auth/google", { method: "POST", headers: ip, body: { credential: "x.y.z" } })).status, 401);
  assert.equal((await google({ sub: "g-4", email: "u@gmail.com", email_verified: false })).status, 401);
  assert.equal((await google({ sub: "g-5", email: "w@gmail.com", aud: "999-zzzzzzzz.apps.googleusercontent.com" })).status, 401);
  const id = users.find((u) => u.email === "new.shopper@gmail.com").id;
  await req("/admin/users/" + id, { method: "PUT", cookie: adminCookie, body: { disabled: true } });
  assert.equal((await google({ sub: "g-1", email: "new.shopper@gmail.com" })).status, 403);

  assert.equal((await setId("")).status, 200);
  assert.equal((await google({ sub: "g-1", email: "new.shopper@gmail.com" })).status, 404);
});

await test("Studio analytics: admin-only, demo until connected, validated settings", async () => {
  assert.equal((await req("/admin/analytics/report/overview?start=2026-12-01&end=2026-12-07&compare=previous")).status, 401);
  assert.equal((await req("/admin/analytics/report/overview?start=2026-12-01&end=2026-12-07", { cookie: customerCookie })).status, 403);
  const r = await req("/admin/analytics/report/overview?start=2026-12-01&end=2026-12-07&compare=previous", { cookie: adminCookie });
  assert.equal(r.status, 200);
  assert.equal(r.data.source, "demo");
  assert.deepEqual(r.data.ranges.compare, { start: "2026-11-24", end: "2026-11-30" });
  assert.ok(r.data.queries.kpis.rows[0].m.length === 10);
  assert.equal((await req("/admin/analytics/report/realtime", { cookie: adminCookie })).data.queries.minutes.rows.length, 30);
  assert.equal((await req("/admin/analytics/report/nope?start=2026-12-01&end=2026-12-07", { cookie: adminCookie })).status, 404);
  assert.equal((await req("/admin/analytics/report/overview?start=bad&end=2026-12-07", { cookie: adminCookie })).status, 400);
  const settings = await req("/admin/analytics/settings", { cookie: adminCookie });
  assert.deepEqual(settings.data, { propertyId: "", serviceAccountEmail: "", keyConfigured: false, connected: false, lastSync: null, lastError: "" });
  assert.equal((await req("/admin/analytics/settings", { method: "PUT", cookie: adminCookie, body: { propertyId: "G-ABCDEF" } })).status, 400);
  assert.equal((await req("/admin/analytics/settings", { method: "PUT", cookie: customerCookie, body: { propertyId: "412345678" } })).status, 403);
});

await test("coupons: Studio manages them; the server prices the order and enforces the limits", async () => {
  const ip = { "X-Forwarded-For": "203.0.113.40" };
  const admin = (method, body, code = "", cookie = adminCookie) =>
    req("/admin/coupons" + (code && "/" + code), { method, cookie, body });
  const coupon = { code: "new20", type: "percent", value: 20, minOrder: 100, maxUses: 5, active: true };
  assert.equal((await admin("POST", coupon, "", customerCookie)).status, 403);
  assert.equal((await admin("POST", { ...coupon, value: 100 })).status, 400);
  assert.equal((await admin("POST", coupon)).data.code, "NEW20");
  assert.equal((await admin("POST", coupon)).status, 409);

  const p = (await req("/products/7")).data;
  assert.equal((await admin("PUT", coupon, "NOPE99")).status, 404);
  await req("/admin/products/7", { method: "PUT", cookie: adminCookie, body: { ...p, stock: 20, salePrice: p.price / 2 } });
  const items = [{ productId: 7, quantity: 2 }];
  const subtotal = p.price;
  const buyer = { ...checkout, phone: "9111111111", email: "coupon@example.test", guestKey: randomUUID(), paymentMode: "cod", items };
  const check = (body) => req("/coupons/check", { method: "POST", headers: ip, body: { items, ...body } });
  const place = (body) => req("/orders", { method: "POST", headers: ip, body: { ...buyer, requestId: randomUUID(), ...body } });

  const quoted = await check({ code: " New20 " });
  assert.deepEqual(quoted.data, { code: "NEW20", discount: Math.floor(subtotal * 20) / 100 }, "comes off the sale price");
  const { discount } = quoted.data;
  assert.match((await check({ code: "WRONG" })).data.error, /isn't valid/);

  assert.equal((await place({ couponCode: "NEW20", couponDiscount: discount + 100 })).status, 409, "never charges a different discount");
  assert.equal((await req("/products/7")).data.stock, 20, "a refused order keeps the stock");
  const requestId = randomUUID();
  const placed = await place({ requestId, couponCode: "NEW20", couponDiscount: discount });
  assert.equal(placed.status, 200);
  assert.equal(placed.data.subtotal, subtotal);
  assert.equal(placed.data.discount, discount);
  assert.equal(placed.data.total, Math.round((subtotal - discount + placed.data.shipping) * 100) / 100);
  assert.equal((await place({ requestId, couponCode: "NEW20", couponDiscount: discount })).data.id, placed.data.id);
  assert.equal((await place({ requestId })).status, 409, "a retry with another coupon doesn't reuse the old price");
  assert.match((await place({ couponCode: "NEW20", couponDiscount: discount })).data.error, /already used/);

  const listed = (await admin("GET")).data.find((c) => c.code === "NEW20");
  assert.equal(listed.uses, 1);
  assert.equal(listed.discountGiven, discount);
  assert.equal((await admin("PUT", { ...coupon, active: false }, "NEW20")).status, 200);
  assert.match((await check({ code: "NEW20" })).data.error, /isn't valid/);
});

await test("Delhivery: PIN check at checkout, booking, a returned parcel and restocking", async () => {
  const ip = { "X-Forwarded-For": "203.0.113.50" };
  const place = (pin) =>
    req("/orders", {
      method: "POST",
      cookie: customerCookie,
      headers: ip,
      body: { ...checkout, requestId: randomUUID(), paymentMode: "cod", pin, items: [{ productId: 8, quantity: 1 }] },
    });
  assert.equal((await req("/shipping/pincode/999999")).data.checked, false, "off until it is set up");
  assert.equal((await req("/admin/shipping", { cookie: customerCookie })).status, 403);
  const config = { enabled: true, mode: "live", liveToken: "token-12345", pickupLocation: "ZOUBA", gstin: "", hsn: "7117", weight: 200, length: 15, width: 12, height: 5 };
  assert.equal((await req("/admin/shipping", { method: "PUT", cookie: adminCookie, body: config })).status, 200);
  assert.deepEqual((await req("/shipping/pincode/999999")).data, { checked: true, serviceable: false });
  assert.match((await place("999999")).data.error, /doesn't deliver to this PIN/);

  const stock = async () => (await req("/products/8")).data.stock;
  const before = await stock();
  const { id } = (await place("600001")).data;
  assert.equal(await stock(), before - 1);
  const admin = (path, method = "POST", body = {}) => req(`/admin/orders/${id}/${path}`, { method, cookie: adminCookie, body });
  await admin("status", "PUT", { status: "Confirmed" });
  const parcel = { weight: 200, length: 15, width: 12, height: 5, confirmUnpaid: true };
  assert.equal((await admin("shipment", "POST", parcel)).status, 409, "cash orders are not booked");
  // The same order paid in full is.
  const db = new DatabaseSync(env.ZOUBA_DEV_DB);
  db.prepare("UPDATE orders SET data=json_set(data,'$.paymentStatus','Paid') WHERE id=?").run(id);
  db.close();
  const booked = await admin("shipment", "POST", parcel);
  assert.equal(booked.data.shipment.waybill, "1490815210001");
  assert.ok(!("guestKeyHash" in booked.data));
  assert.equal((await admin("status", "PUT", { status: "Cancelled" })).status, 409, "the parcel is cancelled first");
  const mine = (await req("/orders", { cookie: customerCookie })).data.find((o) => o.id === id);
  assert.deepEqual(mine.shipment, { waybill: "1490815210001", mode: "live" });

  assert.equal((await admin("restock", "PUT")).status, 409);
  assert.equal((await admin("shipment/refresh")).data.status, "Returned");
  assert.equal(await stock(), before - 1, "not restocked until checked");
  assert.equal((await admin("restock", "PUT")).status, 200);
  assert.equal((await admin("restock", "PUT")).status, 409);
  assert.equal(await stock(), before);
});

child.kill();
delhivery.close();
certs.close();
rmSync(dir, { recursive: true, force: true });
