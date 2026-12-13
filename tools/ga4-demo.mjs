/**
 * Demo data for Studio → Analytics before a GA4 property is connected. Studio labels it
 * "Demo data" everywhere. Numbers are synthetic but shaped like a small Indian jewellery
 * store, stable for a given date (seeded), and internally consistent: totals add up and
 * ratios are worked out from their parts the way GA4 defines them.
 */
import { readFileSync } from "node:fs";

const products = (() => {
  try {
    return JSON.parse(readFileSync(new URL("../data/demo-products.json", import.meta.url))).slice(0, 12);
  } catch {
    return [];
  }
})();

/** Deterministic 0..1 random numbers from a text seed. */
function rng(seed) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353), (h = (h << 13) | (h >>> 19));
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

// [values, weight (share of users), quality (engagement and purchase rate multiplier)]
const channels = [
  ["Organic Search", 0.32, 1.1], ["Direct", 0.21, 1.15], ["Organic Social", 0.16, 0.85], ["Paid Social", 0.12, 0.7],
  ["Paid Search", 0.07, 1.05], ["Referral", 0.05, 1], ["Email", 0.035, 1.6], ["Display", 0.02, 0.5],
  ["Affiliates", 0.01, 0.9], ["Unassigned", 0.005, 0.6],
].map(([v, w, q]) => ({ v: [v], w, q }));
const sources = [
  ["google", "organic", "(organic)", 0.31, 1.1], ["(direct)", "(none)", "(direct)", 0.21, 1.15],
  ["instagram.com", "referral", "(referral)", 0.1, 0.85], ["ig", "paid", "festive_jhumkas", 0.08, 0.7],
  ["facebook.com", "referral", "(referral)", 0.05, 0.8], ["fb", "paid", "wedding_season", 0.04, 0.7],
  ["google", "cpc", "brand_search", 0.07, 1.05], ["newsletter", "email", "diwali_edit", 0.035, 1.6],
  ["pinterest.com", "referral", "(referral)", 0.03, 0.9], ["bing", "organic", "(organic)", 0.01, 1],
  ["whatsapp", "referral", "(referral)", 0.04, 1.3], ["google", "display", "remarketing", 0.02, 0.5],
  ["(not set)", "(not set)", "(not set)", 0.005, 0.6],
].map(([s, m, c, w, q]) => ({ v: [s, m, c], w, q }));
const sourceMedium = sources.map((x) => ({ v: [x.v[0] + " / " + x.v[1]], w: x.w, q: x.q }));
const single = (list) => list.map(([v, w, q = 1]) => ({ v: [v], w, q }));
const POOLS = {
  sessionDefaultChannelGroup: channels,
  firstUserDefaultChannelGroup: channels,
  sessionSourceMedium: sourceMedium,
  country: single([["India", 0.79, 1], ["United States", 0.06, 1.2], ["United Arab Emirates", 0.04, 1.3], ["United Kingdom", 0.03, 1.1], ["Singapore", 0.02, 1.2], ["Canada", 0.018], ["Australia", 0.015], ["Saudi Arabia", 0.01], ["Qatar", 0.008], ["Malaysia", 0.007]]),
  language: single([["English", 0.81], ["Tamil", 0.08], ["Hindi", 0.05], ["Malayalam", 0.03], ["Arabic", 0.02], ["Telugu", 0.01]]),
  deviceCategory: single([["mobile", 0.74, 0.9], ["desktop", 0.22, 1.35], ["tablet", 0.04, 1]]),
  operatingSystem: single([["Android", 0.51, 0.85], ["iOS", 0.25, 1.15], ["Windows", 0.15, 1.3], ["Macintosh", 0.06, 1.4], ["Linux", 0.02], ["Chrome OS", 0.01]]),
  browser: single([["Chrome", 0.6], ["Safari", 0.24, 1.1], ["Samsung Internet", 0.06, 0.8], ["Android Webview", 0.04, 0.6], ["Edge", 0.04, 1.2], ["Firefox", 0.02]]),
  screenResolution: single([["393x873", 0.19], ["412x915", 0.18], ["390x844", 0.14], ["360x800", 0.12], ["1920x1080", 0.1, 1.3], ["1536x864", 0.07, 1.3], ["414x896", 0.06], ["1440x900", 0.05, 1.3], ["768x1024", 0.04], ["2560x1440", 0.03, 1.3]]),
  platform: single([["web", 1]]),
  landingPage: single([["/", 0.44], ["/shop", 0.13, 1.1], ["/product/2", 0.07, 1.2], ["/product/5", 0.06, 1.2], ["/product/7", 0.05, 1.2], ["/collections", 0.05], ["/product/1", 0.04, 1.2], ["/shop/Earrings", 0.04, 1.1], ["/product/12", 0.03, 1.3], ["/about", 0.02, 0.7], ["/contact", 0.02, 0.8], ["(not set)", 0.01, 0.4]]),
};
const JOINT = {
  "firstUserSource|firstUserMedium|firstUserCampaignName": sources,
  "sessionSource|sessionMedium|sessionCampaignName": sources,
  "region|country": single([]).concat(
    [["Tamil Nadu", "India", 0.2], ["Karnataka", "India", 0.15], ["Maharashtra", "India", 0.13], ["Kerala", "India", 0.1], ["Delhi", "India", 0.08], ["Telangana", "India", 0.07], ["West Bengal", "India", 0.03], ["Gujarat", "India", 0.03], ["California", "United States", 0.02], ["Texas", "United States", 0.015], ["Dubai", "United Arab Emirates", 0.03], ["England", "United Kingdom", 0.025], ["Singapore", "Singapore", 0.02], ["Ontario", "Canada", 0.012]].map(([a, b, w]) => ({ v: [a, b], w, q: 1 })),
  ),
  "city|country": [["Chennai", "India", 0.17], ["Bengaluru", "India", 0.14], ["Mumbai", "India", 0.1], ["Kochi", "India", 0.06], ["New Delhi", "India", 0.07], ["Hyderabad", "India", 0.06], ["Coimbatore", "India", 0.05], ["Pune", "India", 0.04], ["Madurai", "India", 0.03], ["Dubai", "United Arab Emirates", 0.03], ["London", "United Kingdom", 0.02], ["Singapore", "Singapore", 0.02], ["San Jose", "United States", 0.012], ["Toronto", "Canada", 0.01]].map(([a, b, w]) => ({ v: [a, b], w, q: 1 })),
  "pagePath|pageTitle": [
    { v: ["/", "ZOUBA · Jewellery for every you"], w: 0.27, q: 1 },
    { v: ["/shop", "Shop all · ZOUBA"], w: 0.17, q: 1 },
    { v: ["/collections", "Collections · ZOUBA"], w: 0.06, q: 1 },
    { v: ["/cart", "Your bag · ZOUBA"], w: 0.05, q: 1.5 },
    { v: ["/checkout", "Checkout · ZOUBA"], w: 0.025, q: 2 },
    { v: ["/account", "Your account · ZOUBA"], w: 0.02, q: 1 },
    ...products.map((p, i) => ({ v: ["/product/" + p.id, p.name + " · ZOUBA"], w: 0.035 - i * 0.002, q: 1.1 })),
  ],
  "itemId|itemName": products.map((p, i) => ({ v: [p.sku, p.name], w: 0.14 - i * 0.009, q: 1, price: p.price })),
};
POOLS.unifiedScreenName = JOINT["pagePath|pageTitle"].map((x) => ({ v: [x.v[1]], w: x.w, q: x.q }));

// Per session: how often each event happens, and the share of users who trigger it.
const EVENTS = {
  page_view: [3.4, 1], session_start: [1, 1], user_engagement: [2.6, 0.82], first_visit: [0.48, 0.68],
  scroll: [1.3, 0.47], view_item: [1.6, 0.41], click: [0.35, 0.18], add_to_cart: [0.12, 0.085],
  begin_checkout: [0.035, 0.032], add_payment_info: [0.022, 0.021], purchase: [0.012, 0.0115],
  form_submit: [0.01, 0.009], view_search_results: [0.09, 0.06],
};
const KEY_EVENTS = ["purchase", "begin_checkout"];
const AOV = 1450;

const DAY = 86400000;
const days = (r) => {
  const out = [];
  for (let t = Date.parse(r.start + "T00:00:00Z"); t <= Date.parse(r.end + "T00:00:00Z"); t += DAY) out.push(t);
  return out;
};
/** Active users on one day: weekly rhythm, slow growth and noise. */
function dailyUsers(t, variant) {
  const r = rng("day" + t + "/" + variant);
  const dow = new Date(t).getUTCDay();
  const weekly = [1.18, 0.92, 0.9, 0.95, 1, 1.06, 1.22][dow];
  const growth = 1 + (t - Date.parse("2026-01-01")) / (365 * DAY) * 0.35;
  return 128 * weekly * growth * (0.85 + r() * 0.3) * (variant ? 0.88 : 1);
}

/** Every count for `u` users at quality `q`; the ratios come from these in derive(). */
function counts(u, q, r) {
  const n = () => 0.9 + r() * 0.2;
  const sessions = u * 1.42 * n();
  const transactions = sessions * 0.012 * q * n();
  const revenue = transactions * AOV * n();
  return {
    activeUsers: u, totalUsers: u * 1.03, newUsers: u * 0.68 * n(), sessions,
    engagedSessions: sessions * Math.min(0.92, 0.6 * q * n()),
    userEngagementDuration: u * 112 * q * n(), eventCount: sessions * 11.5 * n(),
    screenPageViews: sessions * 3.4 * n(), keyEvents: sessions * 0.047 * q * n(),
    keySessions: sessions * 0.036 * q * n(), transactions, ecommercePurchases: transactions,
    purchaseRevenue: revenue, totalRevenue: revenue, refundAmount: revenue * 0.02 * r(),
  };
}
const add = (a, b) => {
  for (const k of Object.keys(b)) a[k] = (a[k] || 0) + b[k];
  return a;
};
function derive(c) {
  return {
    ...c,
    engagementRate: c.sessions ? c.engagedSessions / c.sessions : 0,
    screenPageViewsPerUser: c.activeUsers ? c.screenPageViews / c.activeUsers : 0,
    eventCountPerUser: c.totalUsers ? c.eventCount / c.totalUsers : 0,
    sessionKeyEventRate: c.sessions ? c.keySessions / c.sessions : 0,
    averagePurchaseRevenue: c.transactions ? c.purchaseRevenue / c.transactions : 0,
    averageRevenuePerUser: c.activeUsers ? c.totalRevenue / c.activeUsers : 0,
  };
}
const whole = (name, v) =>
  /Rate|PerUser|average/.test(name) || /Revenue|Amount/.test(name) ? Math.round(v * 100) / 100 : Math.round(v);

/** A dimension that only lives in a joint pool (e.g. city in city|country), summed per value. */
function project(d) {
  for (const [k, list] of Object.entries(JOINT)) {
    const i = k.split("|").indexOf(d);
    if (i < 0) continue;
    const by = new Map();
    for (const x of list) {
      const p = by.get(x.v[i]) || { v: [x.v[i]], w: 0, q: x.q };
      p.w += x.w;
      by.set(x.v[i], p);
    }
    return [...by.values()];
  }
  return null;
}

/** Combinations of dimension values (except date) with their weights. */
function combos(dims) {
  if (!dims.length) return [{ v: [], w: 1, q: 1 }];
  const joint = JOINT[dims.join("|")];
  if (joint) return joint;
  let out = [{ v: [], w: 1, q: 1 }];
  for (const d of dims) {
    if (d === "eventName") {
      out = out.flatMap((o) => Object.keys(EVENTS).map((e) => ({ v: [...o.v, e], w: o.w, q: o.q, event: e })));
      continue;
    }
    const pool = POOLS[d] || project(d) || [{ v: ["(not set)"], w: 1, q: 1 }];
    out = out.flatMap((o) => pool.map((p) => ({ ...p, v: [...o.v, ...p.v], w: o.w * p.w, q: o.q * p.q, event: o.event })));
  }
  return out;
}

/** Metrics for one row of an event report: counts scale with the event's rate. */
function eventMetrics(event, base) {
  const [rate, share] = EVENTS[event];
  const purchase = event === "purchase";
  const c = {
    ...base,
    eventCount: base.sessions * rate,
    totalUsers: base.totalUsers * share,
    activeUsers: base.activeUsers * share,
    keyEvents: KEY_EVENTS.includes(event) ? base.sessions * rate : 0,
    totalRevenue: purchase ? base.totalRevenue : 0,
    purchaseRevenue: purchase ? base.purchaseRevenue : 0,
  };
  return c;
}

/** One query's demo answer, in the same shape as normalize() gives for GA4. */
export function demoQuery(query, range, now, variant = 0) {
  const dims = query.dimensions;
  const seed = dims.join(",") + "|" + variant;
  if (query.realtime) return realtime(query, now);
  const dated = dims[0] === "date";
  const rest = dated ? dims.slice(1) : dims;
  const list = combos(rest);
  const events = rest.includes("eventName") ? Object.keys(EVENTS).length : 1;
  const weightSum = list.reduce((n, x) => n + x.w, 0) / events || 1;
  const allDays = days(range);
  // Users seen on several days count once in a range.
  const unique = allDays.length > 1 ? 0.78 : 1;
  const rows = [];
  const total = {};
  const slots = dated ? allDays.map((t) => [t]) : [allDays];
  for (const slot of slots) {
    const users = slot.reduce((n, t) => n + dailyUsers(t, variant), 0) * (dated ? 1 : unique);
    for (const x of list) {
      const r = rng(seed + "|" + x.v.join("|") + "|" + slot[0]);
      let c = counts((users * x.w) / weightSum, x.q, r);
      if (x.event) c = eventMetrics(x.event, c);
      if (x.price) {
        // About 1.2 pieces per order, so product revenue roughly matches purchase revenue.
        const bought = c.transactions * 1.2;
        c = { ...c, itemsPurchased: bought, itemsAddedToCart: bought * 6.5 * (0.9 + r() * 0.2), itemsViewed: bought * 60 * (0.9 + r() * 0.2), itemRevenue: bought * x.price };
      }
      add(total, c);
      const d = derive(c);
      rows.push({ d: dated ? [new Date(slot[0]).toISOString().slice(0, 10).replaceAll("-", ""), ...x.v] : x.v, m: query.metrics.map((k) => whole(k, d[k] || 0)), _w: d });
    }
  }
  let out = rows;
  // The two filters Studio's reports use: an event list, and "key events only".
  const inList = query.dimensionFilter?.filter?.inListFilter?.values;
  if (inList) out = out.filter((r) => inList.includes(r.d[dims.indexOf("eventName")]));
  if (query.metricFilter) out = out.filter((r) => r._w.keyEvents > 0);
  const order = query.orderBys?.[0];
  if (order?.metric) {
    const k = order.metric.metricName;
    out.sort((a, b) => b._w[k] - a._w[k]);
  }
  if (query.limit) out = out.slice(0, query.limit);
  const t = derive(inList || query.metricFilter ? rows.filter((r) => out.includes(r)).reduce((a, r) => add(a, r._w), {}) : total);
  return {
    dimensions: dims,
    metrics: query.metrics,
    rows: out.map(({ d, m }) => ({ d, m })),
    totals: query.metrics.map((k) => whole(k, t[k] || 0)),
    rowCount: out.length,
  };
}

function realtime(query, now) {
  const minute = Math.floor(now / 60000);
  const perMinute = Array.from({ length: 30 }, (_, i) => {
    const r = rng("rt" + (minute - i));
    return Math.round(2 + r() * 7);
  });
  const users = Math.round(perMinute.reduce((a, b) => a + b, 0) * 0.62);
  const dims = query.dimensions;
  if (dims[0] === "minutesAgo")
    return { dimensions: dims, metrics: query.metrics, rows: perMinute.map((u, i) => ({ d: [String(i).padStart(2, "0")], m: [u] })), totals: [users], rowCount: 30 };
  const rows = combos(dims)
    .map((x) => {
      const r = rng("rt" + minute + x.v.join("|"));
      const u = users * x.w * (0.7 + r() * 0.6);
      const ev = x.event ? EVENTS[x.event][0] * u * 2.2 : u * 14;
      const m = {
        activeUsers: Math.round(x.event ? u * EVENTS[x.event][1] : u),
        eventCount: Math.round(ev),
        screenPageViews: Math.round(u * 3.1),
        keyEvents: x.event ? (KEY_EVENTS.includes(x.event) ? Math.round(ev) : 0) : Math.round(u * 0.06),
      };
      return { d: x.v, m: query.metrics.map((k) => m[k]), _k: m.keyEvents };
    })
    .filter((r) => !query.metricFilter || r._k > 0)
    .filter((r) => r.m.some((v) => v > 0))
    .sort((a, b) => b.m[0] - a.m[0])
    .slice(0, query.limit || 1000);
  const totals = dims.length ? query.metrics.map((_, i) => rows.reduce((n, r) => n + r.m[i], 0)) : null;
  if (!dims.length) {
    const m = { activeUsers: users, eventCount: users * 14, keyEvents: Math.max(0, Math.round(users * 0.06)) };
    return { dimensions: dims, metrics: query.metrics, rows: [{ d: [], m: query.metrics.map((k) => m[k]) }], totals: null, rowCount: 1 };
  }
  return { dimensions: dims, metrics: query.metrics, rows: rows.map(({ d, m }) => ({ d, m })), totals, rowCount: rows.length };
}
