import "./analytics.css";
import { useEffect, useMemo, useState } from "react";
import { api, send } from "../../lib";
import { Card, EmptyState, Icon, timeAgo } from "../ui";
import { BarList, Donut, Funnel, Legend, MinuteColumns, Sparkline, TrendChart, topWithOther, type Series } from "./charts";
import { type Column, DataTable, Delta } from "./DataTable";
import {
  type Filters,
  METRICS,
  OTHER,
  PRESETS,
  type Query,
  type Report,
  type Row,
  SERIES,
  format,
  gaDate,
  label,
  loadFilters,
  presetRange,
  rangeLabel,
  saveFilters,
  totalsRow,
  useReport,
  value,
} from "./data";

const PAGES: { group: string; items: [id: string, label: string][] }[] = [
  { group: "", items: [["overview", "Overview"], ["realtime", "Realtime"]] },
  { group: "Acquisition", items: [["user-acquisition", "User acquisition"], ["traffic-acquisition", "Traffic acquisition"]] },
  { group: "Engagement", items: [["pages", "Pages"], ["landing", "Landing pages"], ["events", "Events"], ["key-events", "Key events"]] },
  { group: "Monetization", items: [["monetization", "Ecommerce"]] },
  { group: "User", items: [["geo", "Geography"], ["tech", "Technology"]] },
  { group: "", items: [["connect", "Connect GA4"]] },
];
const go = (page: string) => (location.hash = "/admin/analytics/" + page);

/** Studio → Analytics: GA4 reports for the store, or labelled demo data until connected. */
export function Analytics({ page = "overview" }: { page?: string }) {
  const [filters, setFilters] = useState<Filters>(loadFilters);
  const update = (f: Filters) => {
    setFilters(f);
    saveFilters(f);
  };
  const known = PAGES.some((g) => g.items.some(([id]) => id === page));
  return (
    <div className="an">
      <nav className="an-tabs" aria-label="Analytics reports">
        {PAGES.map((g, gi) => (
          <div key={gi} className="an-tab-group">
            {g.group && <span className="an-tab-group-label">{g.group}</span>}
            {g.items.map(([id, name]) => (
              <a key={id} href={"#/admin/analytics/" + id} className={"an-tab" + (page === id ? " active" : "")} aria-current={page === id ? "page" : undefined}>
                {name}
              </a>
            ))}
          </div>
        ))}
      </nav>
      {page === "connect" ? (
        <Connect />
      ) : !known ? (
        <EmptyState icon="alert" title="Report not found">
          <a className="ad-btn" href="#/admin/analytics/overview">
            Open the overview
          </a>
        </EmptyState>
      ) : page === "realtime" ? (
        <Realtime />
      ) : (
        <ReportPage key={page} page={page} filters={filters} onFilters={update} />
      )}
    </div>
  );
}

function FilterBar({ filters, onFilters }: { filters: Filters; onFilters: (f: Filters) => void }) {
  return (
    <div className="an-filters">
      <label className="an-filter">
        <span>Date range</span>
        <select
          className="ad-select"
          value={filters.preset}
          onChange={(e) => {
            const preset = e.target.value;
            onFilters({ ...filters, preset, ...(preset === "custom" ? {} : presetRange(preset)) });
          }}
        >
          {PRESETS.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {filters.preset === "custom" && (
        <>
          <label className="an-filter">
            <span>From</span>
            <input type="date" value={filters.start} max={filters.end} onChange={(e) => e.target.value && onFilters({ ...filters, start: e.target.value })} />
          </label>
          <label className="an-filter">
            <span>To</span>
            <input type="date" value={filters.end} min={filters.start} onChange={(e) => e.target.value && onFilters({ ...filters, end: e.target.value })} />
          </label>
        </>
      )}
      <label className="an-filter">
        <span>Compare with</span>
        <select className="ad-select" value={filters.compare} onChange={(e) => onFilters({ ...filters, compare: e.target.value as Filters["compare"] })}>
          <option value="previous">Previous period</option>
          <option value="year">Same period last year</option>
          <option value="none">No comparison</option>
        </select>
      </label>
    </div>
  );
}

function SourceBadge({ data, loading, onRefresh }: { data: Report | null; loading: boolean; onRefresh: () => void }) {
  return (
    <div className="an-source">
      {data?.source === "demo" ? (
        <span className="ad-pill warn" title="Connect your GA4 property to see real numbers.">
          Demo data
        </span>
      ) : data ? (
        <span className="ad-pill good">Google Analytics</span>
      ) : null}
      {data && (
        <span className="ad-muted">
          {rangeLabel(data.ranges.current)}
          {data.ranges.compare && ` vs ${rangeLabel(data.ranges.compare)}`} · updated {timeAgo(data.fetchedAt)}
        </span>
      )}
      <button type="button" className="ad-btn sm ghost" onClick={onRefresh} disabled={loading}>
        {loading ? "Loading…" : "Refresh"}
      </button>
    </div>
  );
}

function ReportPage({ page, filters, onFilters }: { page: string; filters: Filters; onFilters: (f: Filters) => void }) {
  const { data, error, loading, reload } = useReport(page, filters);
  const compare = filters.compare !== "none";
  let body: React.ReactNode = null;
  if (data) {
    const q = data.queries;
    const props = { q, compare };
    body =
      page === "overview" ? <Overview {...props} /> :
      page === "user-acquisition" ? <Acquisition {...props} kind="user" /> :
      page === "traffic-acquisition" ? <Acquisition {...props} kind="traffic" /> :
      page === "pages" ? <Pages {...props} /> :
      page === "landing" ? <Landing {...props} /> :
      page === "events" ? <Events {...props} /> :
      page === "key-events" ? <KeyEvents {...props} /> :
      page === "monetization" ? <Monetization {...props} /> :
      page === "tech" ? <Tech {...props} /> :
      page === "geo" ? <Geo {...props} /> : null;
  }
  return (
    <div className="ad-stack">
      <div className="an-bar-row-top">
        <FilterBar filters={filters} onFilters={onFilters} />
        <SourceBadge data={data} loading={loading} onRefresh={reload} />
      </div>
      {data?.source === "demo" && (
        <div className="ad-banner info" role="status">
          <Icon name="alert" />
          <span>
            These are <b>demo numbers</b>, not your store's. <a href="#/admin/analytics/connect">Connect your GA4 property</a> to see real
            visitors and sales.
          </span>
        </div>
      )}
      {error && (
        <div className="ad-banner bad" role="alert">
          <Icon name="alert" />
          <span>{error}</span>
          <button type="button" className="ad-btn sm" onClick={reload}>
            Try again
          </button>
        </div>
      )}
      {!data && !error && <div className="ad-spinner" aria-label="Loading" />}
      {data && <div className={loading ? "an-refetch" : ""}>{body}</div>}
    </div>
  );
}

type P = { q: Record<string, Query>; compare: boolean };

// ---------- Shared pieces ----------

function Kpi({ q, metric, spark, active, onClick, compare }: { q: Query; metric: string; spark?: number[]; active?: boolean; onClick?: () => void; compare: boolean }) {
  const now = value(q, totalsRow(q), metric);
  const before = value(q, totalsRow(q, true), metric);
  const meta = METRICS[metric];
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} className={"an-kpi" + (active ? " active" : "")} onClick={onClick} aria-pressed={onClick ? !!active : undefined}>
      <span className="an-kpi-label" title={meta?.help}>
        {label(metric)}
        <span className="an-info" aria-label={meta?.help} title={meta?.help}>
          i
        </span>
      </span>
      <span className="an-kpi-value">{format(metric, now)}</span>
      {compare && (
        <span className="an-kpi-delta">
          <Delta metric={metric} now={now} before={before} />
          {before !== undefined && <small className="ad-muted"> vs {format(metric, before)}</small>}
        </span>
      )}
      {spark && <Sparkline values={spark} />}
    </Tag>
  );
}

const COUNTS = new Set(["activeUsers", "newUsers", "sessions", "engagedSessions", "eventCount", "keyEvents", "screenPageViews", "transactions", "totalUsers"]);
type Grain = "day" | "week" | "month";
/** Daily rows of a date query grouped by week or month; ratios worked out from the summed parts. */
function bucket(q: Query, grain: Grain) {
  const groups: { key: string; date: Date; rows: Row[] }[] = [];
  for (const r of q.rows) {
    const d = gaDate(r.d[0]);
    const k =
      grain === "day" ? r.d[0] : grain === "month" ? `${d.getFullYear()}-${d.getMonth()}` : (() => {
        const s = new Date(d);
        s.setDate(d.getDate() - ((d.getDay() + 6) % 7));
        return s.toDateString();
      })();
    const g = groups.find((x) => x.key === k);
    g ? g.rows.push(r) : groups.push({ key: k, date: d, rows: [r] });
  }
  const sum = (rows: Row[], pick: (r: Row) => number[] | null | undefined) => {
    const out = q.metrics.map(() => 0);
    let any = false;
    for (const r of rows) {
      const m = pick(r);
      if (!m) continue;
      any = true;
      m.forEach((v, i) => (out[i] += v));
    }
    return any ? out : null;
  };
  return groups.map((g) => ({
    date: g.date,
    compareDate: g.rows[0].cd ? gaDate(g.rows[0].cd) : null,
    m: sum(g.rows, (r) => r.m)!,
    c: sum(g.rows, (r) => r.c),
  }));
}
/** Daily value of a metric, including rates worked out per day. */
const daily = (q: Query, m: number[], metric: string) => {
  if (metric === "engagementRate") return value(q, { m }, "sessions") ? value(q, { m }, "engagedSessions")! / value(q, { m }, "sessions")! : 0;
  return value(q, { m }, metric) ?? 0;
};

function TrendCard({ title, q, metrics, compare, colors = SERIES }: { title: string; q: Query; metrics: string[]; compare: boolean; colors?: string[] }) {
  const [grain, setGrain] = useState<Grain>("day");
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const buckets = bucket(q, grain);
  const series: Series[] = metrics
    .map((m, i) => ({
      key: m,
      label: label(m),
      color: colors[i],
      values: buckets.map((b) => daily(q, b.m, m)),
      compare: compare ? buckets.map((b) => (b.c ? daily(q, b.c, m) : null)) : undefined,
    }))
    .filter((s) => !hidden.has(s.key));
  return (
    <Card
      title={title}
      action={
        <div className="an-seg" role="group" aria-label="Group by">
          {(["day", "week", "month"] as Grain[]).map((g) => (
            <button key={g} type="button" className={grain === g ? "on" : ""} aria-pressed={grain === g} onClick={() => setGrain(g)}>
              {g === "day" ? "Daily" : g === "week" ? "Weekly" : "Monthly"}
            </button>
          ))}
        </div>
      }
    >
      {metrics.length > 1 && (
        <Legend
          items={metrics.map((m, i) => ({ key: m, label: label(m), color: colors[i] }))}
          hidden={hidden}
          onToggle={(k) => {
            const next = new Set(hidden);
            next.has(k) ? next.delete(k) : next.size < metrics.length - 1 && next.add(k);
            setHidden(next);
          }}
          compare={compare}
        />
      )}
      {metrics.length === 1 && compare && <Legend items={[{ key: metrics[0], label: label(metrics[0]), color: colors[0] }]} compare />}
      <TrendChart dates={buckets.map((b) => b.date)} compareDates={buckets.map((b) => b.compareDate)} series={series} metric={metrics[0]} />
    </Card>
  );
}

/** One series per top dimension value (e.g. channel), from a [date, dimension] query. */
function SplitTrend({ title, q, compare }: { title: string; q: Query; compare: boolean }) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const metric = q.metrics[0];
  const totals = new Map<string, number>();
  for (const r of q.rows) totals.set(r.d[1], (totals.get(r.d[1]) || 0) + r.m[0]);
  const top = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k);
  const dates = [...new Set(q.rows.map((r) => r.d[0]))].sort();
  const at = (name: string, pick: (r: Row) => number | null) =>
    dates.map((d) => {
      const r = q.rows.find((x) => x.d[0] === d && x.d[1] === name);
      return r ? pick(r) : 0;
    });
  const series: Series[] = top
    .map((name, i) => ({
      key: name,
      label: name,
      color: SERIES[i],
      values: at(name, (r) => r.m[0]) as number[],
      compare: compare ? at(name, (r) => r.c?.[0] ?? null) : undefined,
    }))
    .filter((s) => !hidden.has(s.key));
  return (
    <Card title={title}>
      <Legend
        items={top.map((k, i) => ({ key: k, label: k, color: SERIES[i] }))}
        hidden={hidden}
        onToggle={(k) => {
          const next = new Set(hidden);
          next.has(k) ? next.delete(k) : next.size < top.length - 1 && next.add(k);
          setHidden(next);
        }}
        compare={compare}
      />
      <TrendChart dates={dates.map(gaDate)} series={series} metric={metric} />
      <p className="ad-note">Top 5 by {label(metric).toLowerCase()}. The table below has every value.</p>
    </Card>
  );
}

const rowsOf = (q: Query, metric: string, dim = 0) => q.rows.map((r) => ({ label: r.d[dim] || "(not set)", value: value(q, r, metric) ?? 0, compare: r.c ? value(q, { m: r.c }, metric) : null }));
const dim = (key: string, index: number, extra: Partial<Extract<Column, { kind: "dim" }>> = {}): Column => ({ kind: "dim", key, index, ...extra });
const met = (...keys: string[]): Column[] => keys.map((key) => ({ kind: "metric", key }));

function MiniStats({ q, rowQ, metrics, compare }: { q: Query; rowQ?: Query; metrics: string[]; compare: boolean }) {
  const src = rowQ || q;
  return (
    <dl className="an-mini">
      {metrics.map((m) => {
        const now = value(src, totalsRow(src), m),
          before = value(src, totalsRow(src, true), m);
        return (
          <div key={m}>
            <dt title={METRICS[m]?.help}>{label(m)}</dt>
            <dd>
              {format(m, now)} {compare && <Delta metric={m} now={now} before={before} />}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

// ---------- Reports ----------

function Overview({ q, compare }: P) {
  const [picked, setPicked] = useState<string[]>(["activeUsers", "newUsers"]);
  const trend = q.trend;
  const spark = (m: string) => trend.rows.map((r) => daily(trend, r.m, m));
  const kpis: [string, number[] | undefined][] = [
    ["activeUsers", spark("activeUsers")],
    ["newUsers", spark("newUsers")],
    ["totalUsers", undefined],
    ["sessions", spark("sessions")],
    ["engagedSessions", spark("engagedSessions")],
    ["engagementRate", spark("engagementRate")],
    ["avgEngagementPerUser", spark("avgEngagementPerUser")],
    ["eventCount", spark("eventCount")],
    ["keyEvents", spark("keyEvents")],
    ["totalRevenue", spark("totalRevenue")],
  ];
  // Several lines share one axis only when they share a unit (counts of people/visits).
  const pick = (m: string) => {
    if (!trend.metrics.includes(m) && !["engagementRate", "avgEngagementPerUser"].includes(m)) return;
    if (!COUNTS.has(m) || !picked.every((x) => COUNTS.has(x))) return setPicked([m]);
    setPicked(picked.includes(m) ? (picked.length > 1 ? picked.filter((x) => x !== m) : picked) : [...picked, m].slice(-4));
  };
  const devices = q.devices;
  return (
    <div className="ad-stack">
      <div className="an-kpis">
        {kpis.map(([m, s]) => (
          <Kpi key={m} q={q.kpis} metric={m} spark={s} compare={compare} active={picked.includes(m)} onClick={m === "totalUsers" ? undefined : () => pick(m)} />
        ))}
      </div>
      <TrendCard key={picked.join()} title="Trend" q={trend} metrics={picked} compare={compare} />
      <p className="ad-note an-hint">Pick KPI cards to plot them. Counts can share the chart; rates, time and revenue show on their own.</p>
      <div className="an-grid-2">
        <Card title="Sessions by channel" action={<a className="ad-link" href="#/admin/analytics/traffic-acquisition">Traffic acquisition →</a>}>
          <BarList rows={rowsOf(q.channels, "sessions")} metric="sessions" onPick={() => go("traffic-acquisition")} />
        </Card>
        <Card title="Engagement">
          <MiniStats q={q.kpis} metrics={["engagedSessions", "engagementRate", "avgEngagementPerUser"]} compare={compare} />
          <MiniStats q={trend} metrics={["eventsPerSession", "screenPageViewsPerUser", "eventCount"]} compare={compare} />
        </Card>
      </div>
      <DataTable
        title="Channels"
        query={q.channels}
        compare={compare}
        columns={[dim("sessionDefaultChannelGroup", 0), ...met("totalUsers", "newUsers", "sessions", "engagementRate", "keyEvents", "totalRevenue")]}
        barMetric="sessions"
      />
      <div className="an-grid-2">
        <Card title="Key events" action={<a className="ad-link" href="#/admin/analytics/key-events">Key events →</a>}>
          <MiniStats q={q.kpis} metrics={["keyEvents", "totalRevenue"]} compare={compare} />
          <BarList rows={rowsOf(q.keyEvents, "keyEvents")} metric="keyEvents" color={SERIES[0]} />
        </Card>
        <Card title="Users by country" action={<a className="ad-link" href="#/admin/analytics/geo">Geography →</a>}>
          <BarList rows={rowsOf(q.countries, "activeUsers")} metric="activeUsers" />
        </Card>
        <Card title="Users by device" action={<a className="ad-link" href="#/admin/analytics/tech">Technology →</a>}>
          <Donut title="Users by device" metric="activeUsers" slices={topWithOther(rowsOf(devices, "activeUsers"), SERIES, OTHER, 3)} />
        </Card>
        <Card title="Top pages" action={<a className="ad-link" href="#/admin/analytics/pages">Pages →</a>}>
          <BarList rows={rowsOf(q.pages, "screenPageViews")} metric="screenPageViews" />
        </Card>
      </div>
    </div>
  );
}

function Acquisition({ q, compare, kind }: P & { kind: "user" | "traffic" }) {
  const user = kind === "user";
  const m = user ? ["totalUsers", "newUsers", "engagementRate", "keyEvents", "totalRevenue"] : ["sessions", "engagedSessions", "engagementRate", "avgEngagementPerSession", "eventCount", "keyEvents", "totalRevenue"];
  const prefix = user ? "firstUser" : "session";
  return (
    <div className="ad-stack">
      <SplitTrend title={user ? "New users by first user channel" : "Sessions by session channel"} q={q.trend} compare={compare} />
      <DataTable
        title={user ? "First user channel" : "Session channel"}
        query={q.channels}
        compare={compare}
        columns={[dim(prefix + "DefaultChannelGroup", 0), ...met(...m)]}
        barMetric={m[0]}
      />
      <DataTable
        title={user ? "First user source, medium and campaign" : "Session source, medium and campaign"}
        query={q.sources}
        compare={compare}
        columns={[dim(prefix + "Source", 0), dim(prefix + "Medium", 1), dim(prefix + "CampaignName", 2), ...met(...m)]}
        barMetric={m[0]}
        pageSize={25}
      />
      {user && <p className="ad-note">GA4 reports returning users as a segment, not a metric; compare total users with new users here.</p>}
    </div>
  );
}

function Pages({ q, compare }: P) {
  return (
    <div className="ad-stack">
      <TrendCard title="Views and users" q={q.trend} metrics={["screenPageViews", "activeUsers"]} compare={compare} />
      <DataTable
        title="Pages"
        query={q.rows}
        compare={compare}
        pageSize={25}
        barMetric="screenPageViews"
        columns={[
          dim("pagePath", 0, { render: (v) => <a href={"#" + v} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{v}</a> }),
          dim("pageTitle", 1),
          ...met("screenPageViews", "activeUsers", "screenPageViewsPerUser", "avgEngagementPerUser", "eventCount", "keyEvents", "totalRevenue"),
        ]}
      />
    </div>
  );
}

function Landing({ q, compare }: P) {
  return (
    <div className="ad-stack">
      <Card title="Sessions by landing page">
        <BarList rows={rowsOf(q.rows, "sessions").slice(0, 8)} metric="sessions" />
      </Card>
      <DataTable
        title="Landing pages"
        query={q.rows}
        compare={compare}
        pageSize={25}
        barMetric="sessions"
        columns={[dim("landingPage", 0), ...met("sessions", "activeUsers", "newUsers", "engagementRate", "avgEngagementPerSession", "keyEvents", "sessionKeyEventRate")]}
      />
    </div>
  );
}

function Events({ q, compare }: P) {
  const trend = useMemo(() => {
    const by = new Map<string, number[]>();
    const dates = [...new Set(q.trend.rows.map((r) => r.d[0]))].sort();
    for (const r of q.trend.rows) {
      if (!by.has(r.d[1])) by.set(r.d[1], dates.map(() => 0));
      by.get(r.d[1])![dates.indexOf(r.d[0])] = r.m[0];
    }
    return by;
  }, [q.trend]);
  return (
    <div className="ad-stack">
      <Card title="Event count by event">
        <BarList rows={rowsOf(q.rows, "eventCount").slice(0, 10)} metric="eventCount" />
      </Card>
      <DataTable
        title="Events"
        query={q.rows}
        compare={compare}
        pageSize={25}
        barMetric="eventCount"
        columns={[
          dim("eventName", 0, {
            render: (v) => (
              <span className="an-event">
                <code>{v}</code>
                {trend.get(v) && <Sparkline values={trend.get(v)!} />}
              </span>
            ),
          }),
          ...met("eventCount", "totalUsers", "eventCountPerUser", "totalRevenue"),
        ]}
      />
    </div>
  );
}

function KeyEvents({ q, compare }: P) {
  return (
    <div className="ad-stack">
      <div className="an-kpis three">
        {["keyEvents", "sessionKeyEventRate", "totalRevenue"].map((m) => (
          <Kpi key={m} q={q.kpis} metric={m} compare={compare} />
        ))}
      </div>
      <TrendCard title="Key events over time" q={q.trend} metrics={["keyEvents"]} compare={compare} />
      <DataTable title="Key events" query={q.rows} compare={compare} columns={[dim("eventName", 0), ...met("keyEvents", "totalUsers", "totalRevenue")]} barMetric="keyEvents" />
      <DataTable
        title="Key events by source / medium"
        query={q.sources}
        compare={compare}
        pageSize={25}
        columns={[dim("eventName", 0), dim("sessionSourceMedium", 1), ...met("keyEvents", "totalRevenue")]}
        barMetric="keyEvents"
      />
      <p className="ad-note">Mark which events count as key events in GA4 → Admin → Events. Purchase is a key event by default.</p>
    </div>
  );
}

const FUNNEL_LABELS: [string, string][] = [
  ["view_item", "Viewed a product"],
  ["add_to_cart", "Added to bag"],
  ["begin_checkout", "Started checkout"],
  ["add_payment_info", "Chose payment"],
  ["purchase", "Purchased"],
];
function Monetization({ q, compare }: P) {
  const f = q.funnel;
  const steps = FUNNEL_LABELS.map(([e, name]) => ({ label: name, value: f.rows.find((r) => r.d[0] === e)?.m[0] || 0 }));
  return (
    <div className="ad-stack">
      <div className="an-kpis">
        {["totalRevenue", "purchaseRevenue", "averagePurchaseRevenue", "transactions", "ecommercePurchases", "averageRevenuePerUser", "refundAmount"].map((m) => (
          <Kpi key={m} q={q.kpis} metric={m} compare={compare} />
        ))}
      </div>
      <TrendCard title="Purchase revenue" q={q.trend} metrics={["purchaseRevenue"]} compare={compare} />
      <div className="an-grid-2">
        <Card title="Purchase journey">
          <Funnel steps={steps} />
          <p className="ad-note">
            Users who triggered each step in this period (an open funnel: a step can include people who skipped earlier ones). Completion:{" "}
            <b>{steps[0].value ? ((steps[4].value / steps[0].value) * 100).toFixed(2) : "0"}%</b>.
          </p>
        </Card>
        <Card title="Revenue by product">
          <BarList rows={q.items.rows.slice(0, 8).map((r) => ({ label: r.d[1] || r.d[0], value: value(q.items, r, "itemRevenue") ?? 0 }))} metric="itemRevenue" />
        </Card>
      </div>
      <DataTable
        title="Products"
        query={q.items}
        compare={compare}
        pageSize={25}
        barMetric="itemRevenue"
        columns={[dim("itemName", 1), dim("itemId", 0), ...met("itemsViewed", "itemsAddedToCart", "itemsPurchased", "itemRevenue")]}
      />
    </div>
  );
}

function Tech({ q, compare }: P) {
  const [view, setView] = useState("os");
  const tabs: [string, string, string][] = [
    ["os", "Operating system", "operatingSystem"],
    ["browsers", "Browser", "browser"],
    ["resolutions", "Screen resolution", "screenResolution"],
    ["platforms", "Platform", "platform"],
  ];
  const [, name, key] = tabs.find((t) => t[0] === view)!;
  const cols = met("activeUsers", "sessions", "engagementRate", "avgEngagementPerUser", "keyEvents");
  return (
    <div className="ad-stack">
      <div className="an-grid-2">
        <Card title="Users by device">
          <Donut title="Users by device" metric="activeUsers" slices={topWithOther(rowsOf(q.devices, "activeUsers"), SERIES, OTHER, 3)} />
        </Card>
        <Card title="Engagement rate by device">
          <BarList rows={rowsOf(q.devices, "engagementRate")} metric="engagementRate" />
          <MiniStats q={q.devices} metrics={["activeUsers", "sessions", "keyEvents"]} compare={compare} />
        </Card>
      </div>
      <DataTable title="Devices" query={q.devices} compare={compare} columns={[dim("deviceCategory", 0), ...cols]} barMetric="activeUsers" />
      <div className="an-seg wide" role="tablist">
        {tabs.map(([id, n]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} className={view === id ? "on" : ""} onClick={() => setView(id)}>
            {n}
          </button>
        ))}
      </div>
      <div className="an-grid-2 wide-left">
        <DataTable key={view} title={name} query={q[view]} compare={compare} columns={[dim(key, 0), ...cols]} barMetric="activeUsers" />
        <Card title={`Users by ${name.toLowerCase()}`}>
          <Donut title={name} metric="activeUsers" slices={topWithOther(rowsOf(q[view], "activeUsers"), SERIES, OTHER, 4)} />
        </Card>
      </div>
    </div>
  );
}

function Geo({ q, compare }: P) {
  const [view, setView] = useState<"countries" | "regions" | "cities">("countries");
  const cols = met("activeUsers", "sessions", "engagementRate", "keyEvents");
  return (
    <div className="ad-stack">
      <div className="an-grid-2">
        <Card title="Users by country">
          <BarList rows={rowsOf(q.countries, "activeUsers").slice(0, 10)} metric="activeUsers" />
        </Card>
        <Card title="Users by city">
          <BarList rows={q.cities.rows.slice(0, 10).map((r) => ({ label: `${r.d[0]}, ${r.d[1]}`, value: value(q.cities, r, "activeUsers") ?? 0 }))} metric="activeUsers" />
        </Card>
      </div>
      <div className="an-seg wide" role="tablist">
        {(["countries", "regions", "cities"] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? "on" : ""} onClick={() => setView(v)}>
            {v === "countries" ? "Country" : v === "regions" ? "Region" : "City"}
          </button>
        ))}
      </div>
      <DataTable
        key={view}
        title={view}
        query={q[view]}
        compare={compare}
        pageSize={25}
        barMetric="activeUsers"
        columns={view === "countries" ? [dim("country", 0), ...cols] : [dim(view === "regions" ? "region" : "city", 0), dim("country", 1), ...cols]}
      />
      <DataTable title="Language" query={q.languages} compare={compare} columns={[dim("language", 0), ...met("activeUsers", "sessions")]} barMetric="activeUsers" />
      <p className="ad-note">Age, gender and interests need Google signals turned on in GA4 and enough visitors to pass Google's privacy thresholds, so they aren't shown here.</p>
    </div>
  );
}

function Realtime() {
  const f = useMemo(() => ({ preset: "today", start: "", end: "", compare: "none" as const }), []);
  const { data, error, loading, reload } = useReport("realtime", f, true);
  const q = data?.queries;
  const minutes = q ? Array.from({ length: 30 }, (_, i) => q.minutes.rows.find((r) => Number(r.d[0]) === 29 - i)?.m[0] || 0) : [];
  const total = q?.total.rows[0];
  return (
    <div className="ad-stack">
      <div className="an-bar-row-top">
        <p className="an-live">
          <span className="an-pulse" aria-hidden="true" /> Live · refreshes every 30 seconds
          {data && <span className="ad-muted"> · updated {new Date(data.fetchedAt).toLocaleTimeString("en-IN")}</span>}
        </p>
        <div className="an-source">
          {data?.source === "demo" && <span className="ad-pill warn">Demo data</span>}
          <button type="button" className="ad-btn sm ghost" onClick={reload} disabled={loading}>
            {loading ? "Loading…" : "Refresh"}
          </button>
        </div>
      </div>
      {error && (
        <div className="ad-banner bad" role="alert">
          <Icon name="alert" />
          <span>{error}</span>
          <button type="button" className="ad-btn sm" onClick={reload}>
            Try again
          </button>
        </div>
      )}
      {!q ? (
        !error && <div className="ad-spinner" aria-label="Loading" />
      ) : (
        <>
          <div className="an-grid-2 wide-right">
            <Card title="Active users in the last 30 minutes">
              <p className="an-hero">{format("activeUsers", value(q.total, total, "activeUsers"))}</p>
              <MiniStats q={q.total} metrics={["eventCount", "keyEvents"]} compare={false} />
            </Card>
            <Card title="Active users per minute">
              <MinuteColumns values={minutes} />
            </Card>
          </div>
          <div className="an-grid-3">
            <Card title="Users by country">
              <BarList rows={rowsOf(q.countries, "activeUsers")} metric="activeUsers" />
            </Card>
            <Card title="Users by city">
              <BarList rows={rowsOf(q.cities, "activeUsers")} metric="activeUsers" />
            </Card>
            <Card title="Users by device">
              <Donut title="Users by device" metric="activeUsers" slices={topWithOther(rowsOf(q.devices, "activeUsers"), SERIES, OTHER, 3)} />
            </Card>
          </div>
          <div className="an-grid-2">
            <DataTable title="Active pages" query={q.pages} compare={false} columns={[dim("unifiedScreenName", 0), ...met("screenPageViews", "activeUsers")]} barMetric="screenPageViews" />
            <DataTable title="Events" query={q.events} compare={false} columns={[dim("eventName", 0, { render: (v) => <code>{v}</code> }), ...met("eventCount")]} barMetric="eventCount" />
          </div>
          <Card title="Key events in the last 30 minutes">
            {q.keyEvents.rows.length ? <BarList rows={rowsOf(q.keyEvents, "keyEvents")} metric="keyEvents" /> : <p className="ad-muted">None yet.</p>}
          </Card>
          <p className="ad-note">GA4's realtime report doesn't include traffic sources; see Traffic acquisition for those (available after a few hours).</p>
        </>
      )}
    </div>
  );
}

type Settings = { propertyId: string; serviceAccountEmail: string; keyConfigured: boolean; connected: boolean; lastSync: string | null; lastError: string };
function Connect() {
  const [s, setS] = useState<Settings | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () =>
    api<Settings>("/admin/analytics/settings")
      .then(setS)
      .catch((e) => setMsg({ text: e.message, bad: true }));
  useEffect(() => {
    void load();
  }, []);
  if (!s) return msg ? <div className="ad-banner bad">{msg.text}</div> : <div className="ad-spinner" aria-label="Loading" />;
  return (
    <div className="ad-stack an-connect">
      <Card title="Connection">
        <p>
          {s.connected ? (
            <span className="ad-pill good">Connected</span>
          ) : (
            <span className="ad-pill warn">Not connected: reports show demo data</span>
          )}{" "}
          {s.lastSync && <span className="ad-muted">Last successful sync {timeAgo(s.lastSync)}.</span>}
        </p>
        {s.lastError && (
          <div className="ad-banner bad" role="alert">
            <Icon name="alert" />
            <span>{s.lastError}</span>
          </div>
        )}
      </Card>
      <Card title="Connect your GA4 property">
        <ol className="an-steps">
          <li>
            In <b>Google Cloud Console</b> (the same project as your Google sign-in is fine), open <b>APIs &amp; Services → Library</b> and enable the{" "}
            <b>Google Analytics Data API</b>.
          </li>
          <li>
            Open <b>IAM &amp; Admin → Service accounts</b>, create one (e.g. <code>zouba-analytics</code>), then under <b>Keys → Add key → JSON</b> download its key file.
          </li>
          <li>
            In <b>Google Analytics → Admin → Property access management</b>, add the service account's email as a <b>Viewer</b>.
          </li>
          <li>
            Copy the <b>Property ID</b> from <b>Admin → Property details</b> (digits only; it is not the <code>G-</code> measurement ID).
          </li>
          <li>Paste both below and save. The key is stored encrypted and never shown again.</li>
        </ol>
        <form
          className="ad-stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            setBusy(true);
            setMsg(null);
            try {
              const next = await api<Settings>(
                "/admin/analytics/settings",
                send("PUT", {
                  propertyId: String(d.get("propertyId") || ""),
                  serviceAccountJson: String(d.get("key") || ""),
                  clearKey: d.get("clearKey") === "on",
                }),
              );
              setS(next);
              (e.target as HTMLFormElement).reset();
              if (next.connected) {
                // Proves the connection with a real request.
                const end = presetRange("7");
                await api(`/admin/analytics/report/overview?start=${end.start}&end=${end.end}&compare=none&refresh=1`);
                setMsg({ text: "Connected. Your reports now show Google Analytics data.", bad: false });
              } else setMsg({ text: "Saved. Reports show demo data until both fields are set.", bad: false });
            } catch (err) {
              setMsg({ text: (err as Error).message, bad: true });
            } finally {
              setBusy(false);
              void load();
            }
          }}
        >
          <label className="ad-field">
            <span>GA4 property ID</span>
            <input name="propertyId" className="ad-mono" inputMode="numeric" defaultValue={s.propertyId} placeholder="412345678" />
          </label>
          <label className="ad-field">
            <span>Service account key (JSON)</span>
            <textarea
              name="key"
              rows={5}
              className="ad-mono"
              autoComplete="off"
              spellCheck={false}
              placeholder={s.keyConfigured ? `Saved for ${s.serviceAccountEmail}. Leave blank to keep it.` : '{ "type": "service_account", … }'}
            />
            <small>Paste the whole downloaded file. It is encrypted on the server and never sent back to the browser.</small>
          </label>
          {s.keyConfigured && (
            <label className="ad-toggle">
              <input name="clearKey" type="checkbox" role="switch" />
              <span className="ad-switch" aria-hidden="true" />
              <span>
                <b>Remove the saved key</b>
              </span>
            </label>
          )}
          {msg && (
            <div className={"ad-banner " + (msg.bad ? "bad" : "info")} role="status">
              <span>{msg.text}</span>
            </div>
          )}
          <div className="ad-row end">
            <button className="ad-btn primary" disabled={busy}>
              {busy ? "Checking…" : "Save and test"}
            </button>
          </div>
        </form>
      </Card>
      <p className="ad-note">
        Studio only reads reports (read-only access). Data refreshes every 10 minutes (realtime every 30 seconds); use Refresh for the newest numbers. GA4 can take
        24–48 hours to process a day fully.
      </p>
    </div>
  );
}

