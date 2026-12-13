/**
 * Studio → Analytics: reports from the Google Analytics 4 Data API.
 *
 * The store signs in to Google as a service account (its JSON key is stored encrypted and
 * never sent to the browser), asks only for the fixed reports defined in REPORTS, and caches
 * the answers. Until a property is connected, the same reports are filled with clearly
 * labelled demo data from ga4-demo.mjs.
 */
import { createSign } from "node:crypto";
import { seal, unseal } from "./payment-core.mjs";
import { demoQuery } from "./ga4-demo.mjs";

const DATA_API = "https://analyticsdata.googleapis.com/v1beta/properties/";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";

const q = (dimensions, metrics, extra = {}) => ({ dimensions, metrics, ...extra });
const desc = (metric) => ({ orderBys: [{ metric: { metricName: metric }, desc: true }] });
const byDate = { orderBys: [{ dimension: { dimensionName: "date" } }] };
const keyEventsOnly = {
  metricFilter: { filter: { fieldName: "keyEvents", numericFilter: { operation: "GREATER_THAN", value: { int64Value: "0" } } } },
};
export const FUNNEL = ["view_item", "add_to_cart", "begin_checkout", "add_payment_info", "purchase"];

const ACQ_USER = ["totalUsers", "newUsers", "engagementRate", "keyEvents", "totalRevenue"];
const ACQ_TRAFFIC = ["sessions", "engagedSessions", "engagementRate", "userEngagementDuration", "eventCount", "keyEvents", "totalRevenue"];
const TECH = ["activeUsers", "sessions", "engagementRate", "userEngagementDuration", "keyEvents"];
const GEO = ["activeUsers", "sessions", "engagementRate", "keyEvents"];

/**
 * Every report Studio can ask for, by name. Metric and dimension names are the GA4 Data API's
 * own (https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema).
 */
export const REPORTS = {
  overview: {
    kpis: q([], ["activeUsers", "newUsers", "totalUsers", "sessions", "engagedSessions", "engagementRate", "userEngagementDuration", "eventCount", "keyEvents", "totalRevenue"]),
    trend: q(["date"], ["activeUsers", "newUsers", "sessions", "engagedSessions", "keyEvents", "totalRevenue", "eventCount", "screenPageViews", "userEngagementDuration"], byDate),
    channels: q(["sessionDefaultChannelGroup"], ["totalUsers", "newUsers", "sessions", "engagementRate", "keyEvents", "totalRevenue"], desc("sessions")),
    countries: q(["country"], GEO, { ...desc("activeUsers"), limit: 10 }),
    devices: q(["deviceCategory"], ["activeUsers", "sessions", "engagementRate"], desc("activeUsers")),
    pages: q(["pagePath"], ["screenPageViews", "activeUsers"], { ...desc("screenPageViews"), limit: 8 }),
    keyEvents: q(["eventName"], ["keyEvents", "totalRevenue"], { ...desc("keyEvents"), ...keyEventsOnly, limit: 8 }),
  },
  realtime: {
    total: q([], ["activeUsers", "eventCount", "keyEvents"], { realtime: true }),
    minutes: q(["minutesAgo"], ["activeUsers"], { realtime: true }),
    countries: q(["country"], ["activeUsers"], { realtime: true, ...desc("activeUsers"), limit: 10 }),
    cities: q(["city"], ["activeUsers"], { realtime: true, ...desc("activeUsers"), limit: 10 }),
    devices: q(["deviceCategory"], ["activeUsers"], { realtime: true, ...desc("activeUsers") }),
    pages: q(["unifiedScreenName"], ["screenPageViews", "activeUsers"], { realtime: true, ...desc("screenPageViews"), limit: 10 }),
    events: q(["eventName"], ["eventCount"], { realtime: true, ...desc("eventCount"), limit: 15 }),
    keyEvents: q(["eventName"], ["keyEvents"], { realtime: true, ...desc("keyEvents"), ...keyEventsOnly, limit: 10 }),
  },
  "user-acquisition": {
    trend: q(["date", "firstUserDefaultChannelGroup"], ["newUsers"], byDate),
    channels: q(["firstUserDefaultChannelGroup"], ACQ_USER, desc("totalUsers")),
    sources: q(["firstUserSource", "firstUserMedium", "firstUserCampaignName"], ACQ_USER, { ...desc("totalUsers"), limit: 500 }),
  },
  "traffic-acquisition": {
    trend: q(["date", "sessionDefaultChannelGroup"], ["sessions"], byDate),
    channels: q(["sessionDefaultChannelGroup"], ACQ_TRAFFIC, desc("sessions")),
    sources: q(["sessionSource", "sessionMedium", "sessionCampaignName"], ACQ_TRAFFIC, { ...desc("sessions"), limit: 500 }),
  },
  pages: {
    trend: q(["date"], ["screenPageViews", "activeUsers"], byDate),
    rows: q(["pagePath", "pageTitle"], ["screenPageViews", "activeUsers", "userEngagementDuration", "eventCount", "keyEvents", "totalRevenue"], { ...desc("screenPageViews"), limit: 500 }),
  },
  landing: {
    rows: q(["landingPage"], ["sessions", "activeUsers", "newUsers", "engagementRate", "userEngagementDuration", "keyEvents", "sessionKeyEventRate"], { ...desc("sessions"), limit: 500 }),
  },
  events: {
    rows: q(["eventName"], ["eventCount", "totalUsers", "eventCountPerUser", "totalRevenue"], { ...desc("eventCount"), limit: 200 }),
    trend: q(["date", "eventName"], ["eventCount"], { ...byDate, limit: 10000 }),
  },
  "key-events": {
    kpis: q([], ["keyEvents", "sessionKeyEventRate", "totalRevenue"]),
    trend: q(["date"], ["keyEvents"], byDate),
    rows: q(["eventName"], ["keyEvents", "totalUsers", "totalRevenue"], { ...desc("keyEvents"), ...keyEventsOnly }),
    sources: q(["eventName", "sessionSourceMedium"], ["keyEvents", "totalRevenue"], { ...desc("keyEvents"), ...keyEventsOnly, limit: 500 }),
  },
  monetization: {
    kpis: q([], ["totalRevenue", "purchaseRevenue", "averagePurchaseRevenue", "transactions", "ecommercePurchases", "averageRevenuePerUser", "refundAmount"]),
    trend: q(["date"], ["purchaseRevenue", "transactions"], byDate),
    items: q(["itemId", "itemName"], ["itemsViewed", "itemsAddedToCart", "itemsPurchased", "itemRevenue"], { ...desc("itemRevenue"), limit: 500 }),
    funnel: q(["eventName"], ["totalUsers"], {
      dimensionFilter: { filter: { fieldName: "eventName", inListFilter: { values: FUNNEL } } },
    }),
  },
  tech: {
    devices: q(["deviceCategory"], TECH, desc("activeUsers")),
    os: q(["operatingSystem"], TECH, { ...desc("activeUsers"), limit: 50 }),
    browsers: q(["browser"], TECH, { ...desc("activeUsers"), limit: 50 }),
    resolutions: q(["screenResolution"], TECH, { ...desc("activeUsers"), limit: 50 }),
    platforms: q(["platform"], TECH, desc("activeUsers")),
  },
  geo: {
    countries: q(["country"], GEO, { ...desc("activeUsers"), limit: 250 }),
    regions: q(["region", "country"], GEO, { ...desc("activeUsers"), limit: 250 }),
    cities: q(["city", "country"], GEO, { ...desc("activeUsers"), limit: 250 }),
    languages: q(["language"], ["activeUsers", "sessions"], { ...desc("activeUsers"), limit: 50 }),
  },
};

const iso = (d) => d.toISOString().slice(0, 10);
const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 86400000;
/** Checks the requested range and works out the comparison range. Throws a message. */
export function ranges({ start, end, compare }, today = new Date()) {
  if (!dateRe.test(start || "") || !dateRe.test(end || "")) throw Error("Choose a valid date range.");
  const s = Date.parse(start + "T00:00:00Z"),
    e = Date.parse(end + "T00:00:00Z");
  if (!(s <= e)) throw Error("The start date must be before the end date.");
  if (e - s > 730 * DAY) throw Error("Choose a range of at most two years.");
  if (e > Date.parse(iso(today) + "T00:00:00Z") + DAY) throw Error("The range can't end in the future.");
  const current = { start, end };
  if (compare === "previous") {
    const len = e - s + DAY;
    return { current, compare: { start: iso(new Date(s - len)), end: iso(new Date(s - DAY)) } };
  }
  if (compare === "year") {
    const back = (t) => {
      const d = new Date(t);
      d.setUTCFullYear(d.getUTCFullYear() - 1);
      return iso(d);
    };
    return { current, compare: { start: back(s), end: back(e) } };
  }
  return { current, compare: null };
}

/** GA4's answer as { dimensions, metrics, rows: [{ d, m }], totals } with numbers, not strings. */
export function normalize(query, res) {
  const rows = (res.rows || []).map((r) => ({
    d: (r.dimensionValues || []).map((v) => v.value),
    m: (r.metricValues || []).map((v) => Number(v.value)),
  }));
  const totals = res.totals?.[0]?.metricValues?.map((v) => Number(v.value)) || null;
  return { dimensions: query.dimensions, metrics: query.metrics, rows, totals, rowCount: res.rowCount ?? rows.length };
}

/** Joins the comparison period onto each row as `c` (by dimension values; by position for dates). */
function merge(current, previous) {
  if (!previous) return current;
  const dated = current.dimensions[0] === "date";
  if (dated) {
    // Dates differ between periods: the nth day lines up with the nth day.
    const seriesKey = (r) => r.d.slice(1).join("\u0001");
    const groups = new Map();
    for (const r of previous.rows) groups.set(seriesKey(r), [...(groups.get(seriesKey(r)) || []), r]);
    const seen = new Map();
    for (const r of current.rows) {
      const k = seriesKey(r),
        i = seen.get(k) || 0;
      seen.set(k, i + 1);
      const p = groups.get(k)?.[i];
      if (p) {
        r.c = p.m;
        r.cd = p.d[0];
      }
    }
  } else {
    const index = new Map(previous.rows.map((r) => [r.d.join("\u0001"), r.m]));
    for (const r of current.rows) r.c = index.get(r.d.join("\u0001")) || null;
  }
  current.compareTotals = previous.totals;
  return current;
}

export function createAnalytics(db, key, { fetcher = fetch, now = () => Date.now(), log = console.error } = {}) {
  db.exec("CREATE TABLE IF NOT EXISTS analytics(id INTEGER PRIMARY KEY,data TEXT NOT NULL)");
  const read = () => {
    const row = db.prepare("SELECT data FROM analytics WHERE id=1").get();
    return { propertyId: "", clientEmail: "", privateKey: "", ...(row ? unseal(row.data, key) : {}) };
  };
  const cache = new Map();
  let token = { value: "", until: 0, email: "" };
  let status = { lastSync: null, lastError: "" };

  async function accessToken(c) {
    if (token.value && token.email === c.clientEmail && now() < token.until) return token.value;
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const iat = Math.floor(now() / 1000);
    const head = b64({ alg: "RS256", typ: "JWT" }) + "." + b64({ iss: c.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + 3600 });
    let assertion;
    try {
      assertion = head + "." + createSign("RSA-SHA256").update(head).sign(c.privateKey).toString("base64url");
    } catch {
      throw Error("The saved service account key can't be used. Upload the JSON key again.");
    }
    const r = await fetcher(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
      signal: AbortSignal.timeout(10000),
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok || !body.access_token)
      throw Error("Google refused the service account (" + (body.error_description || body.error || r.status) + ").");
    token = { value: body.access_token, until: now() + (Number(body.expires_in) || 3600) * 1000 - 60000, email: c.clientEmail };
    return token.value;
  }

  async function callGa(c, query, range) {
    const { realtime, ...spec } = query;
    const body = { ...spec, dimensions: spec.dimensions.map((name) => ({ name })), metrics: spec.metrics.map((name) => ({ name })) };
    if (!realtime) {
      body.dateRanges = [{ startDate: range.start, endDate: range.end }];
      body.metricAggregations = ["TOTAL"];
    }
    const url = DATA_API + c.propertyId + (realtime ? ":runRealtimeReport" : ":runReport");
    const send = async () =>
      fetcher(url, {
        method: "POST",
        headers: { Authorization: "Bearer " + (await accessToken(c)), "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
    let r = await send();
    if (r.status === 401) {
      token.value = "";
      r = await send();
    }
    const res = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = res.error?.message || "HTTP " + r.status;
      if (r.status === 429 || res.error?.status === "RESOURCE_EXHAUSTED")
        throw Error("Google Analytics quota reached for now. Try again in an hour. (" + msg + ")");
      if (r.status === 403)
        throw Error("The service account can't read this property. In GA4 → Admin → Property access management, add " + c.clientEmail + " as a Viewer. (" + msg + ")");
      throw Error("Google Analytics answered: " + msg);
    }
    return normalize(query, res);
  }

  return {
    /** What Studio shows; the private key never leaves the server. */
    adminView() {
      const c = read();
      return {
        propertyId: c.propertyId,
        serviceAccountEmail: c.clientEmail,
        keyConfigured: !!c.privateKey,
        connected: !!(c.propertyId && c.privateKey),
        lastSync: status.lastSync,
        lastError: status.lastError,
      };
    },
    /** `serviceAccountJson` blank keeps the saved key; `clearKey` removes it. Throws a message. */
    save(input) {
      const c = read();
      const propertyId = String(input.propertyId ?? "").trim();
      if (propertyId && !/^\d{5,15}$/.test(propertyId))
        throw Error("The GA4 property ID is a number, e.g. 412345678 (Admin → Property details). It is not the G- measurement ID.");
      let { clientEmail, privateKey } = c;
      const json = typeof input.serviceAccountJson === "string" ? input.serviceAccountJson.trim() : "";
      if (json) {
        let k;
        try {
          k = JSON.parse(json);
        } catch {
          throw Error("That isn't a JSON key file. Paste the whole file Google downloaded.");
        }
        if (k.type !== "service_account" || !/^[^\s@]+@[^\s@]+\.iam\.gserviceaccount\.com$/.test(k.client_email || "") || !/BEGIN PRIVATE KEY/.test(k.private_key || ""))
          throw Error("That JSON file isn't a service account key (it needs type, client_email and private_key).");
        clientEmail = k.client_email;
        privateKey = k.private_key;
      }
      if (input.clearKey === true) clientEmail = privateKey = "";
      db.prepare("INSERT INTO analytics VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data").run(
        seal({ propertyId, clientEmail, privateKey }, key),
      );
      cache.clear();
      token.value = "";
      status = { lastSync: null, lastError: "" };
      return this.adminView();
    },
    /**
     * One named report for a date range. Returns
     * { report, source: "ga4" | "demo", fetchedAt, ranges, queries: { id: { dimensions, metrics, rows, totals, ... } } }.
     */
    async report(name, params, { refresh = false } = {}) {
      const spec = REPORTS[name];
      if (!spec) throw Object.assign(Error("Unknown report."), { status: 404 });
      const realtime = name === "realtime";
      const r = realtime ? { current: null, compare: null } : ranges(params, new Date(now()));
      const c = read();
      const live = !!(c.propertyId && c.privateKey);
      const cacheKey = JSON.stringify([live && c.propertyId, name, r]);
      const hit = cache.get(cacheKey);
      const ttl = realtime ? 30000 : 10 * 60000;
      if (!refresh && hit && now() - hit.at < ttl) return hit.value;
      const queries = {};
      for (const [id, query] of Object.entries(spec)) {
        if (!live) {
          queries[id] = merge(demoQuery(query, r.current, now()), r.compare && demoQuery(query, r.compare, now(), 1));
          continue;
        }
        try {
          const current = await callGa(c, query, r.current);
          queries[id] = merge(current, r.compare && (await callGa(c, query, r.compare)));
        } catch (e) {
          status.lastError = e.message;
          log("GA4 report failed:", name, id, e.message);
          throw Object.assign(Error(e.message), { status: 502 });
        }
      }
      const value = { report: name, source: live ? "ga4" : "demo", fetchedAt: new Date(now()).toISOString(), ranges: r, queries };
      if (live) status = { lastSync: value.fetchedAt, lastError: "" };
      cache.set(cacheKey, { at: now(), value });
      // Keep the cache small: drop the oldest entries.
      if (cache.size > 200) cache.delete(cache.keys().next().value);
      return value;
    },
  };
}
