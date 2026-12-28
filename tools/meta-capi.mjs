/**
 * Meta (Facebook/Instagram) marketing: settings, the product catalogue feed and the
 * Conversions API. The access token is encrypted at rest and never returned by the API.
 * Event and field names follow Meta's docs (Graph API v27.0, checked December 2026).
 */
import { createHash } from "node:crypto";
import { seal, unseal } from "./payment-core.mjs";

export const GRAPH_VERSION = "v27.0";
/** Events the browser may ask the server to report. Purchase is only ever sent by the server. */
export const BROWSER_EVENTS = ["PageView", "ViewContent", "AddToCart", "InitiateCheckout", "AddPaymentInfo"];
const defaults = { pixelId: "", accessToken: "", testEventCode: "", includeDemoInFeed: false, gaId: "", pixelOff: false };
/**
 * The live store's own Pixel, used there until Studio saves another ID or a blank one (off).
 * Tied to the live address so local, test and preview copies never report to the real Pixel.
 */
const livePixelId = "1120984797277252";
const liveHosts = ["zouba.in", "www.zouba.in"];
/** A Google Analytics 4 measurement ID, e.g. G-AB12CD34EF. */
export const gaIdRe = /^G-[A-Z0-9]{4,16}$/;

const sha256 = (v) => createHash("sha256").update(v).digest("hex");
/** Meta: trim and lowercase emails before hashing. */
export const normalizeEmail = (e) => String(e || "").trim().toLowerCase();
/** Meta: digits only, no leading zeros, with country code. Indian 10-digit mobiles get 91. */
export function normalizePhone(p) {
  const digits = String(p || "").replace(/\D/g, "").replace(/^0+/, "");
  return digits.length === 10 ? "91" + digits : digits;
}
/** The _fbp / _fbc cookies set by Meta's pixel, read from a Cookie header. */
export function metaCookies(cookieHeader = "") {
  const get = (name) =>
    cookieHeader
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith(name + "="))
      ?.slice(name.length + 1);
  return { fbp: get("_fbp"), fbc: get("_fbc") };
}

/**
 * One Conversions API event. Contact details are hashed; IP, user agent and the pixel
 * cookies are sent as-is, as Meta requires.
 */
export function buildEvent({ name, id, url, ip, userAgent, fbp, fbc, email, phone, custom, time = Date.now() }) {
  const user_data = {
    ...(ip ? { client_ip_address: ip } : {}),
    ...(userAgent ? { client_user_agent: userAgent } : {}),
    ...(fbp ? { fbp } : {}),
    ...(fbc ? { fbc } : {}),
    ...(email ? { em: [sha256(normalizeEmail(email))] } : {}),
    ...(phone && normalizePhone(phone) ? { ph: [sha256(normalizePhone(phone))] } : {}),
  };
  return {
    event_name: name,
    event_time: Math.floor(time / 1000),
    event_id: id,
    action_source: "website",
    ...(url ? { event_source_url: url } : {}),
    user_data,
    ...(custom ? { custom_data: custom } : {}),
  };
}

/** Purchase details for an order, shared by the server event and the catalogue ids. */
export const purchaseData = (order) => ({
  currency: "INR",
  value: order.total,
  content_type: "product",
  content_ids: order.items.map((l) => l.sku || String(l.productId)),
  contents: order.items.map((l) => ({ id: l.sku || String(l.productId), quantity: l.quantity })),
  num_items: order.items.reduce((n, l) => n + l.quantity, 0),
});

const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
const price = (n) => `${Number(n).toFixed(2)} INR`;
/**
 * The products both feeds list, as Meta catalogue fields. `imageUrl(path)` turns a stored image
 * path into a public JPEG/PNG URL (Meta does not accept WebP); it returns "" when none is
 * available, and a product without a usable photo is left out.
 */
function catalogItems({ products, origin, brand, includeDemo, imageUrl }) {
  return products
    .filter((p) => p.active && (includeDemo || !p.isDemo))
    .map((p) => {
      const image = imageUrl(p.image);
      if (!image) return null;
      return {
        id: p.sku,
        title: p.name,
        // Meta wants plain text without links; fall back to the name when empty.
        description: String(p.description || p.name).replace(/https?:\/\/\S+/g, "").trim() || p.name,
        availability: p.stock > 0 ? "in stock" : "out of stock",
        condition: "new",
        price: price(p.price),
        sale_price: p.salePrice != null ? price(p.salePrice) : "",
        link: `${origin}/#/product/${p.id}`,
        image_link: image,
        additional_image_link: String(p.gallery || "")
          .split("|")
          .filter(Boolean)
          .map(imageUrl)
          .filter(Boolean)
          .slice(0, 20),
        brand,
        product_type: p.category,
        google_product_category: "Apparel & Accessories > Jewelry",
        quantity_to_sell_on_facebook: Math.max(0, p.stock),
      };
    })
    .filter(Boolean);
}

const feedColumns = [
  "id", "title", "description", "availability", "condition", "price", "sale_price", "link",
  "image_link", "additional_image_link", "brand", "product_type", "google_product_category",
  "quantity_to_sell_on_facebook",
];
/** The catalogue as a Meta data-feed CSV. Takes the same options as `catalogItems`. */
export function catalogCsv(options) {
  const rows = catalogItems(options).map((item) => feedColumns.map((c) => item[c]));
  return [feedColumns, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

const xmlEscapes = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
const xmlText = (v) =>
  String(v ?? "")
    // Control characters and lone surrogates are not allowed in XML, even escaped.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|\p{Surrogate}/gu, "")
    .replace(/[&<>"']/g, (c) => xmlEscapes[c]);
/** Meta's docs show these without the `g:` prefix, which is for Google Merchant Center's fields. */
const metaOnlyFields = new Set(["additional_image_link", "quantity_to_sell_on_facebook"]);
/** The same catalogue as an RSS 2.0 XML feed with Google's `g:` product fields, which Meta also reads. */
export function catalogXml(options) {
  const tag = (name, value) => `<${name}>${xmlText(value)}</${name}>`;
  const items = catalogItems(options).map((item) => {
    const fields = Object.entries(item)
      // One element per extra photo; empty fields (no sale price) are left out.
      .flatMap(([name, value]) => (Array.isArray(value) ? value : [value]).map((v) => [name, v]))
      .filter(([, value]) => value !== "")
      .map(([name, value]) => "      " + tag(metaOnlyFields.has(name) ? name : "g:" + name, value));
    return ["    <item>", ...fields, "    </item>"].join("\n");
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    "  <channel>",
    "    " + tag("title", options.brand),
    "    " + tag("link", options.origin),
    "    " + tag("description", `${options.brand} product catalogue`),
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}

/** Marketing settings and sending, stored encrypted in the given database. */
export function createMarketing(db, key, { fetcher = fetch, log = console.error } = {}) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS marketing(id INTEGER PRIMARY KEY,data TEXT NOT NULL);CREATE TABLE IF NOT EXISTS marketing_audit(id INTEGER PRIMARY KEY,actor TEXT NOT NULL,event TEXT NOT NULL,created_at TEXT NOT NULL);",
  );
  const read = () => {
    const row = db.prepare("SELECT data FROM marketing WHERE id=1").get();
    return row ? { ...defaults, ...unseal(row.data, key) } : { ...defaults };
  };
  /** The Pixel ID in use for a request to `host`. Settings saved before `pixelOff` existed get the default. */
  const activePixelId = (c, host) =>
    c.pixelId || (!c.pixelOff && liveHosts.includes(String(host || "").toLowerCase()) ? livePixelId : "");
  const audit = (actor, event) =>
    db
      .prepare("INSERT INTO marketing_audit(actor,event,created_at) VALUES(?,?,?)")
      .run(actor, event, new Date().toISOString());
  /** Sends events to Meta. Never throws: ads reporting must not break shopping. */
  // While a test event code is saved, every event goes to Events Manager → Test events only.
  const send = async (events) => {
    let c;
    try {
      c = read();
    } catch {
      // Unreadable settings (e.g. ZOUBA_CONFIG_KEY changed): skip reporting, never crash.
      log("Meta settings could not be decrypted; events were not sent.");
      return { sent: false, reason: "settings unreadable" };
    }
    if (!c.pixelId || !c.accessToken || !events.length) return { sent: false, reason: "not configured" };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const r = await fetcher(
        `https://graph.facebook.com/${GRAPH_VERSION}/${c.pixelId}/events?access_token=${encodeURIComponent(c.accessToken)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            data: events,
            ...(c.testEventCode ? { test_event_code: c.testEventCode } : {}),
          }),
          signal: controller.signal,
        },
      );
      const body = await r.json().catch(() => ({}));
      if (!r.ok) {
        log("Meta Conversions API rejected events:", body?.error?.message || r.status);
        return { sent: false, reason: body?.error?.message || `HTTP ${r.status}` };
      }
      return { sent: true, received: body.events_received };
    } catch (e) {
      log("Meta Conversions API unreachable:", e.name);
      return { sent: false, reason: "Meta could not be reached" };
    } finally {
      clearTimeout(timer);
    }
  };
  return {
    read,
    send,
    /** Safe for anyone: the pixel and measurement ids are public by design. */
    publicConfig: (host) => {
      const c = read();
      return { pixelId: activePixelId(c, host), gaId: c.gaId || "" };
    },
    adminView: (host) => {
      const c = read();
      return {
        pixelId: activePixelId(c, host),
        tokenConfigured: !!c.accessToken,
        testEventCode: c.testEventCode,
        includeDemoInFeed: c.includeDemoInFeed,
        gaId: c.gaId || "",
      };
    },
    /** Blank token keeps the saved one; clearToken removes it. Throws a message on bad input. */
    save(input, actor) {
      const c = read();
      const pixelId = String(input.pixelId ?? "").trim();
      if (pixelId && !/^\d{5,20}$/.test(pixelId)) throw Error("The Pixel ID is a number of 5 to 20 digits.");
      const testEventCode = String(input.testEventCode ?? "").trim();
      if (testEventCode && !/^[A-Za-z0-9]{1,40}$/.test(testEventCode)) throw Error("Test event code should be letters and digits, e.g. TEST12345.");
      if (typeof input.includeDemoInFeed !== "boolean") throw Error("Choose whether demo products go in the catalogue.");
      // Older clients don't send it: keep the saved one.
      const gaId = input.gaId === undefined ? c.gaId || "" : String(input.gaId).trim().toUpperCase();
      if (gaId && !gaIdRe.test(gaId)) throw Error("The Google Analytics measurement ID looks like G-AB12CD34EF.");
      const token = typeof input.accessToken === "string" ? input.accessToken.trim() : "";
      if (token.length > 1024 || /\s/.test(token)) throw Error("That access token doesn't look right.");
      const next = {
        pixelId,
        // Studio shows the default ID in the field, so saving a blank one means "off".
        pixelOff: !pixelId,
        testEventCode,
        includeDemoInFeed: input.includeDemoInFeed,
        gaId,
        accessToken: input.clearToken === true ? "" : token || c.accessToken,
      };
      db.prepare(
        "INSERT INTO marketing VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
      ).run(seal(next, key));
      audit(actor, "marketing_configuration_updated");
      return this.adminView();
    },
    audit,
  };
}
