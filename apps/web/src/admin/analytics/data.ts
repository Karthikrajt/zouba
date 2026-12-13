import { useEffect, useRef, useState } from "react";
import { api } from "../../lib";

export type Row = { d: string[]; m: number[]; c?: number[] | null; cd?: string };
export type Query = {
  dimensions: string[];
  metrics: string[];
  rows: Row[];
  totals: number[] | null;
  compareTotals?: number[] | null;
  rowCount: number;
};
export type Range = { start: string; end: string };
export type Report = {
  report: string;
  source: "ga4" | "demo";
  fetchedAt: string;
  ranges: { current: Range | null; compare: Range | null };
  queries: Record<string, Query>;
};
export type Filters = { preset: string; start: string; end: string; compare: "none" | "previous" | "year" };

/** GA4 metric names → how Studio shows them. `up` says whether a rise is good news. */
type Meta = { label: string; fmt: "int" | "pct" | "money" | "sec" | "dec"; up?: boolean; help: string };
export const METRICS: Record<string, Meta> = {
  activeUsers: { label: "Active users", fmt: "int", up: true, help: "People who had an engaged session, or whose first visit was in this period (GA4 activeUsers)." },
  newUsers: { label: "New users", fmt: "int", up: true, help: "People who visited for the first time (GA4 newUsers)." },
  totalUsers: { label: "Total users", fmt: "int", up: true, help: "Everyone who triggered any event (GA4 totalUsers)." },
  sessions: { label: "Sessions", fmt: "int", up: true, help: "Visits that started on your store (GA4 sessions)." },
  engagedSessions: { label: "Engaged sessions", fmt: "int", up: true, help: "Visits longer than 10 seconds, with a key event, or with 2+ page views (GA4 engagedSessions)." },
  engagementRate: { label: "Engagement rate", fmt: "pct", up: true, help: "Engaged sessions ÷ sessions (GA4 engagementRate)." },
  userEngagementDuration: { label: "Engagement time", fmt: "sec", up: true, help: "Total time your store was in the foreground (GA4 userEngagementDuration)." },
  avgEngagementPerUser: { label: "Avg. engagement time", fmt: "sec", up: true, help: "Average engagement time per active user: userEngagementDuration ÷ activeUsers, as GA4 shows it." },
  avgEngagementPerSession: { label: "Avg. engagement time per session", fmt: "sec", up: true, help: "userEngagementDuration ÷ sessions." },
  eventCount: { label: "Event count", fmt: "int", up: true, help: "Every event recorded (GA4 eventCount)." },
  keyEvents: { label: "Key events", fmt: "int", up: true, help: "Events marked as key events in GA4, such as purchase (GA4 keyEvents, formerly conversions)." },
  sessionKeyEventRate: { label: "Session key event rate", fmt: "pct", up: true, help: "Share of sessions with a key event (GA4 sessionKeyEventRate)." },
  totalRevenue: { label: "Total revenue", fmt: "money", up: true, help: "Purchase revenue plus any other revenue, minus refunds (GA4 totalRevenue)." },
  purchaseRevenue: { label: "Purchase revenue", fmt: "money", up: true, help: "Revenue from purchase events (GA4 purchaseRevenue)." },
  averagePurchaseRevenue: { label: "Avg. purchase revenue", fmt: "money", up: true, help: "Purchase revenue ÷ purchases (GA4 averagePurchaseRevenue)." },
  transactions: { label: "Transactions", fmt: "int", up: true, help: "Purchases with a transaction ID (GA4 transactions)." },
  ecommercePurchases: { label: "Ecommerce purchases", fmt: "int", up: true, help: "Times shoppers completed a purchase (GA4 ecommercePurchases)." },
  averageRevenuePerUser: { label: "ARPU", fmt: "money", up: true, help: "Total revenue ÷ active users (GA4 averageRevenuePerUser)." },
  refundAmount: { label: "Refunds", fmt: "money", up: false, help: "Refunded amount (GA4 refundAmount)." },
  screenPageViews: { label: "Views", fmt: "int", up: true, help: "Pages viewed, repeats included (GA4 screenPageViews)." },
  screenPageViewsPerUser: { label: "Views per user", fmt: "dec", up: true, help: "Views ÷ active users." },
  eventCountPerUser: { label: "Events per user", fmt: "dec", up: true, help: "Event count ÷ total users (GA4 eventCountPerUser)." },
  eventsPerSession: { label: "Events per session", fmt: "dec", up: true, help: "Event count ÷ sessions." },
  itemsViewed: { label: "Items viewed", fmt: "int", up: true, help: "Product views (GA4 itemsViewed)." },
  itemsAddedToCart: { label: "Added to bag", fmt: "int", up: true, help: "Units added to the bag (GA4 itemsAddedToCart)." },
  itemsPurchased: { label: "Items purchased", fmt: "int", up: true, help: "Units purchased (GA4 itemsPurchased)." },
  itemRevenue: { label: "Item revenue", fmt: "money", up: true, help: "Revenue from these products (GA4 itemRevenue)." },
};
export const DIMENSIONS: Record<string, string> = {
  date: "Date", sessionDefaultChannelGroup: "Session channel", firstUserDefaultChannelGroup: "First user channel",
  sessionSource: "Session source", sessionMedium: "Session medium", sessionCampaignName: "Session campaign",
  firstUserSource: "First user source", firstUserMedium: "First user medium", firstUserCampaignName: "First user campaign",
  sessionSourceMedium: "Session source / medium", country: "Country", region: "Region", city: "City", language: "Language",
  deviceCategory: "Device", operatingSystem: "Operating system", browser: "Browser", screenResolution: "Screen resolution",
  platform: "Platform", pagePath: "Page path", pageTitle: "Page title", landingPage: "Landing page", eventName: "Event name",
  itemId: "Product ID", itemName: "Product name", unifiedScreenName: "Page title", minutesAgo: "Minutes ago",
};

const inr0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const int = new Intl.NumberFormat("en-IN");
const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
export function format(metric: string, v: number | null | undefined, short = false) {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const f = METRICS[metric]?.fmt || "int";
  if (f === "pct") return (v * 100).toFixed(1) + "%";
  if (f === "money") return short && Math.abs(v) >= 100000 ? "₹" + compact.format(v) : inr0.format(v);
  if (f === "sec") {
    const s = Math.round(v);
    return s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
  }
  if (f === "dec") return v.toFixed(2);
  return short && Math.abs(v) >= 10000 ? compact.format(v) : int.format(Math.round(v));
}
export const label = (k: string) => METRICS[k]?.label || DIMENSIONS[k] || k;

/** Change from the comparison value; null when there's nothing to compare. */
export function change(now: number | undefined, before: number | null | undefined) {
  if (now === undefined || before === null || before === undefined || !Number.isFinite(before)) return null;
  if (before === 0) return now === 0 ? 0 : null;
  return (now - before) / Math.abs(before);
}

/** A row's value for a metric, including the averages GA4 shows but the API leaves to us. */
export function value(q: Query, r: { m: number[] } | null | undefined, metric: string): number | undefined {
  if (!r) return undefined;
  const get = (k: string) => {
    const i = q.metrics.indexOf(k);
    return i < 0 ? undefined : r.m[i];
  };
  const div = (a?: number, b?: number) => (a === undefined || b === undefined ? undefined : b ? a / b : 0);
  if (metric === "avgEngagementPerUser") return div(get("userEngagementDuration"), get("activeUsers"));
  if (metric === "avgEngagementPerSession") return div(get("userEngagementDuration"), get("sessions"));
  if (metric === "eventsPerSession") return div(get("eventCount"), get("sessions"));
  if (metric === "screenPageViewsPerUser" && get("screenPageViewsPerUser") === undefined) return div(get("screenPageViews"), get("activeUsers"));
  return get(metric);
}
/** Totals as a row (GA4's totals for the whole range, not only the rows shown). */
export const totalsRow = (q: Query, compare = false) => {
  const t = compare ? q.compareTotals : q.totals;
  return t ? { m: t } : q.dimensions.length === 0 ? (compare ? (q.rows[0]?.c ? { m: q.rows[0].c } : null) : q.rows[0]) : null;
};

// ---- Dates ----
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const PRESETS: [id: string, label: string][] = [
  ["today", "Today"], ["yesterday", "Yesterday"], ["7", "Last 7 days"], ["28", "Last 28 days"], ["30", "Last 30 days"],
  ["90", "Last 90 days"], ["month", "This month"], ["lastmonth", "Last month"], ["custom", "Custom range"],
];
export function presetRange(id: string, today = new Date()): Range {
  const d = (offset: number) => {
    const x = new Date(today);
    x.setDate(x.getDate() + offset);
    return isoDay(x);
  };
  if (id === "today") return { start: d(0), end: d(0) };
  if (id === "yesterday") return { start: d(-1), end: d(-1) };
  if (id === "month") return { start: isoDay(new Date(today.getFullYear(), today.getMonth(), 1)), end: d(0) };
  if (id === "lastmonth")
    return { start: isoDay(new Date(today.getFullYear(), today.getMonth() - 1, 1)), end: isoDay(new Date(today.getFullYear(), today.getMonth(), 0)) };
  // GA4's "Last N days" ends yesterday, so today's partial day doesn't drag the trend down.
  const n = Number(id) || 28;
  return { start: d(-n), end: d(-1) };
}
export const gaDate = (s: string) => new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8));
export const shortDate = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
export const rangeLabel = (r: Range | null) =>
  r ? `${shortDate(new Date(r.start + "T00:00"))} – ${new Date(r.end + "T00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : "";

const FILTERS_KEY = "zouba-analytics-filters";
export function loadFilters(): Filters {
  try {
    const f = JSON.parse(sessionStorage.getItem(FILTERS_KEY) || "");
    if (f.preset === "custom" && f.start && f.end) return f;
    if (f.preset) return { ...f, ...presetRange(f.preset) };
  } catch {}
  return { preset: "28", compare: "previous", ...presetRange("28") };
}
export const saveFilters = (f: Filters) => {
  try {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify(f));
  } catch {}
};

/** Loads one named report for the filters; keeps the last answer on screen while refetching. */
export function useReport(name: string, f: Filters, live = false) {
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const force = useRef(false);
  useEffect(() => {
    let on = true;
    setLoading(true);
    const qs = new URLSearchParams({ start: f.start, end: f.end, compare: f.compare, ...(force.current ? { refresh: "1" } : {}) });
    force.current = false;
    api<Report>(`/admin/analytics/report/${name}?${qs}`)
      .then((r) => {
        if (!on) return;
        setData(r);
        setError("");
      })
      .catch((e) => on && setError((e as Error).message))
      .finally(() => on && setLoading(false));
    return () => {
      on = false;
    };
  }, [name, f.start, f.end, f.compare, tick]);
  // Realtime refreshes itself every 30 seconds.
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setTick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, [live]);
  const reload = () => {
    force.current = true;
    setTick((n) => n + 1);
  };
  return { data, error, loading, reload };
}

/** Downloads rows as a CSV file (Excel opens it). Cells that look like formulas are escaped. */
export function downloadCsv(name: string, header: string[], rows: (string | number)[][]) {
  const cell = (v: string | number) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s) && typeof v === "string") s = "'" + s;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "﻿" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = name.replace(/[^a-z0-9-]+/gi, "-").toLowerCase() + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Categorical slots in fixed order (validated: adjacent CVD ΔE ≥ 11.8 on white). */
export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17"];
export const OTHER = "#9aa0a6";
