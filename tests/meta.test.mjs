// Unit tests for the Meta Conversions API helpers. No network: fetch is mocked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  GRAPH_VERSION,
  buildEvent,
  catalogCsv,
  catalogXml,
  createMarketing,
  metaCookies,
  normalizePhone,
  purchaseData,
} from "../tools/meta-capi.mjs";
import { seal } from "../tools/payment-core.mjs";

const sha = (v) => createHash("sha256").update(v).digest("hex");

await test("events hash contact details the way Meta requires, and nothing else", () => {
  const e = buildEvent({
    name: "Purchase",
    id: "order-1",
    url: "https://shop.test/#/confirmation",
    ip: "203.0.113.5",
    userAgent: "Mozilla/5.0",
    fbp: "fb.1.1700000000000.123",
    fbc: "fb.1.1700000000000.AbC",
    email: "  Priya.Raman@Example.TEST ",
    phone: "98765 43210",
    custom: { currency: "INR", value: 899 },
    time: 1_700_000_000_000,
  });
  assert.equal(e.event_name, "Purchase");
  assert.equal(e.event_id, "order-1");
  assert.equal(e.event_time, 1_700_000_000);
  assert.equal(e.action_source, "website");
  assert.deepEqual(e.user_data.em, [sha("priya.raman@example.test")]);
  assert.deepEqual(e.user_data.ph, [sha("919876543210")], "Indian mobile gets country code 91");
  assert.equal(e.user_data.client_ip_address, "203.0.113.5", "IP is never hashed");
  assert.equal(e.user_data.fbp, "fb.1.1700000000000.123");
  assert.equal(e.custom_data.value, 899);
});

await test("phone and cookie helpers", () => {
  assert.equal(normalizePhone("+91 98765-43210"), "919876543210");
  assert.equal(normalizePhone("09876543210"), "919876543210");
  assert.deepEqual(metaCookies("a=1; _fbp=fb.1.2.3; _fbc=fb.1.2.x"), { fbp: "fb.1.2.3", fbc: "fb.1.2.x" });
  const p = purchaseData({ total: 1798, items: [{ sku: "EAR-001", productId: 4, quantity: 2, unitPrice: 899 }] });
  assert.deepEqual(p.content_ids, ["EAR-001"]);
  assert.equal(p.num_items, 2);
});

await test("catalogue CSV quotes values and skips products without a usable photo", () => {
  const csv = catalogCsv({
    products: [
      { id: 1, sku: "A-1", name: 'Ring "Rose"', description: "", category: "Rings", price: 500, salePrice: 450, stock: 3, image: "/assets/a.webp", active: true, isDemo: false },
      { id: 2, sku: "B-1", name: "No photo", description: "x", category: "Rings", price: 10, salePrice: null, stock: 0, image: "/assets/none.webp", active: true, isDemo: false },
    ],
    origin: "https://shop.test",
    brand: "ZOUBA",
    includeDemo: false,
    imageUrl: (src) => (src === "/assets/a.webp" ? "https://shop.test/assets/a-feed.jpg" : ""),
  });
  const rows = csv.trim().split("\r\n");
  assert.equal(rows.length, 2);
  assert.match(rows[1], /"Ring ""Rose"""/);
  assert.match(rows[1], /"500\.00 INR","450\.00 INR"/);
});

await test("catalogue XML escapes text, repeats extra photos and omits empty fields", () => {
  const item = { category: "Rings", price: 500, stock: 3, image: "/a.jpg", active: true, isDemo: false };
  const xml = catalogXml({
    products: [
      { ...item, id: 1, sku: "A-1", name: 'Rose & "Gold" <set>', description: "Line one\u0007\nLine two 💍\ud83d", salePrice: 450, gallery: "/b.jpg|/none.webp|/c.jpg" },
      { ...item, id: 2, sku: "B-1", name: "Plain", description: "", salePrice: null, stock: 0 },
      { ...item, id: 3, sku: "C-1", name: "No photo", image: "/none.webp" },
      { ...item, id: 4, sku: "D-1", name: "Demo", isDemo: true },
    ],
    origin: "https://shop.test",
    brand: "ZOUBA",
    includeDemo: false,
    imageUrl: (src) => (src.endsWith(".jpg") ? "https://shop.test" + src : ""),
  });
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<rss version="2\.0" xmlns:g="http:\/\/base\.google\.com\/ns\/1\.0">/);
  const items = xml.match(/<item>[\s\S]*?<\/item>/g);
  assert.equal(items.length, 2, "no photo and demo products are left out");
  assert.ok(items[0].includes("<g:title>Rose &amp; &quot;Gold&quot; &lt;set&gt;</g:title>"));
  assert.ok(items[0].includes("<g:description>Line one\nLine two 💍</g:description>"));
  assert.ok(items[0].includes("<g:price>500.00 INR</g:price>"));
  assert.ok(items[0].includes("<g:sale_price>450.00 INR</g:sale_price>"));
  assert.deepEqual(items[0].match(/<additional_image_link>[^<]*/g).map((x) => x.split(">")[1]), [
    "https://shop.test/b.jpg",
    "https://shop.test/c.jpg",
  ]);
  assert.ok(items[1].includes("<g:availability>out of stock</g:availability>"));
  assert.ok(items[1].includes("<quantity_to_sell_on_facebook>0<"));
  assert.ok(!/sale_price|additional_image_link/.test(items[1]));
});

await test("the live store has its Pixel by default; other hosts don't, and Studio can replace it or turn it off", () => {
  const m = createMarketing(new DatabaseSync(":memory:"), randomBytes(32));
  const save = (pixelId) => m.save({ pixelId, includeDemoInFeed: false }, "admin");
  assert.equal(m.publicConfig("zouba.in").pixelId, "1120984797277252");
  assert.equal(m.adminView("zouba.in").pixelId, "1120984797277252");
  for (const host of [undefined, "localhost:5173", "preview.hostingersite.com", "zouba.in.example.test"])
    assert.equal(m.publicConfig(host).pixelId, "", `no default on ${host}`);
  save("123456789012345");
  assert.equal(m.publicConfig("zouba.in").pixelId, "123456789012345");
  save("");
  assert.equal(m.publicConfig("zouba.in").pixelId, "", "a saved blank turns it off");
});

await test("settings saved before the default Pixel existed get it", () => {
  const db = new DatabaseSync(":memory:");
  const key = randomBytes(32);
  const m = createMarketing(db, key);
  db.prepare("INSERT INTO marketing VALUES(1,?)").run(seal({ pixelId: "", gaId: "G-AB12CD34EF" }, key));
  assert.deepEqual(m.publicConfig("zouba.in"), { pixelId: "1120984797277252", gaId: "G-AB12CD34EF" });
});

await test("sending posts to the current Graph API with the event id; skipped when not configured", async () => {
  const db = new DatabaseSync(":memory:");
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ events_received: 1 }), { status: 200 });
  };
  const m = createMarketing(db, randomBytes(32), { fetcher, log: () => {} });
  const event = buildEvent({ name: "PageView", id: "evt-12345678" });
  assert.equal((await m.send([event])).sent, false, "no pixel or token: nothing sent");
  m.save({ pixelId: "123456789012345", accessToken: "token-fixture", testEventCode: "TEST1", includeDemoInFeed: false }, "admin");
  const r = await m.send([event]);
  assert.equal(r.sent, true);
  assert.match(calls[0].url, new RegExp(`^https://graph\\.facebook\\.com/${GRAPH_VERSION}/123456789012345/events\\?access_token=token-fixture$`));
  assert.equal(calls[0].body.data[0].event_id, "evt-12345678");
  assert.equal(calls[0].body.test_event_code, "TEST1");
  assert.ok(!JSON.stringify(m.adminView()).includes("token-fixture"));
  const offline = createMarketing(new DatabaseSync(":memory:"), randomBytes(32), {
    fetcher: async () => {
      throw new Error("offline");
    },
    log: () => {},
  });
  offline.save({ pixelId: "123456789012345", accessToken: "t", includeDemoInFeed: false }, "admin");
  assert.equal((await offline.send([event])).sent, false, "network failures never throw");
  // Settings sealed with another key (e.g. ZOUBA_CONFIG_KEY changed) are skipped, not thrown.
  const wrongKey = createMarketing(db, randomBytes(32), { fetcher, log: () => {} });
  assert.equal((await wrongKey.send([event])).sent, false);
});
