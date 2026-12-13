import { useMemo, useState } from "react";
import { Icon } from "../ui";
import { METRICS, type Query, type Row, change, downloadCsv, format, label, totalsRow, value } from "./data";

export type Column =
  | { kind: "dim"; key: string; index: number; label?: string; render?: (v: string, r: Row) => React.ReactNode }
  | { kind: "metric"; key: string; label?: string };

/**
 * A GA4-style report table: search, sort, page size, columns on/off, a totals row from GA4,
 * the change against the comparison period, and CSV export.
 */
export function DataTable({
  title,
  query,
  columns,
  compare,
  onRow,
  pageSize: initialSize = 10,
  barMetric,
}: {
  title: string;
  query: Query;
  columns: Column[];
  compare: boolean;
  onRow?: (r: Row) => void;
  pageSize?: number;
  /** A metric whose cells get an in-cell bar (conditional formatting). */
  barMetric?: string;
}) {
  const firstMetric = columns.find((c) => c.kind === "metric")?.key || "";
  const [sort, setSort] = useState<{ key: string; desc: boolean }>({ key: firstMetric, desc: true });
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(initialSize);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [picking, setPicking] = useState(false);
  const shownCols = columns.filter((c) => !hidden.has(c.key));
  const dims = columns.filter((c) => c.kind === "dim") as Extract<Column, { kind: "dim" }>[];

  const rows = useMemo(() => {
    const t = term.trim().toLowerCase();
    const list = query.rows.filter((r) => !t || dims.some((c) => (r.d[c.index] || "").toLowerCase().includes(t)));
    const col = columns.find((c) => c.key === sort.key);
    const get = (r: Row) => (col?.kind === "dim" ? r.d[col.index] || "" : value(query, r, sort.key) ?? 0);
    return [...list].sort((a, b) => {
      const x = get(a),
        y = get(b);
      const cmp = typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number);
      return sort.desc ? -cmp : cmp;
    });
  }, [query, term, sort, columns]);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const at = Math.min(page, pages - 1);
  const slice = rows.slice(at * size, at * size + size);
  const total = totalsRow(query),
    totalBefore = totalsRow(query, true);
  const barMax = barMetric ? Math.max(0, ...query.rows.map((r) => value(query, r, barMetric) ?? 0)) : 0;
  const head = (c: Column) => c.label || label(c.key);

  const exportCsv = () =>
    downloadCsv(
      title,
      shownCols.map(head),
      rows.map((r) => shownCols.map((c) => (c.kind === "dim" ? r.d[c.index] : Number((value(query, r, c.key) ?? 0).toFixed(4))))),
    );

  return (
    <div className="an-table-card">
      <div className="an-table-tools">
        <label className="ad-input-icon">
          <Icon name="search" size={16} />
          <input
            type="search"
            placeholder="Search"
            aria-label={`Search ${title}`}
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              setPage(0);
            }}
          />
        </label>
        <span className="ad-muted an-count">
          {rows.length.toLocaleString("en-IN")} row{rows.length === 1 ? "" : "s"}
          {query.rowCount > query.rows.length ? ` (top ${query.rows.length} of ${query.rowCount.toLocaleString("en-IN")})` : ""}
        </span>
        <div className="an-menu-wrap">
          <button type="button" className="ad-btn sm ghost" aria-expanded={picking} onClick={() => setPicking(!picking)}>
            Columns
          </button>
          {picking && (
            <div className="an-menu" role="menu">
              {columns.map((c) => (
                <label key={c.key} className="an-menu-item">
                  <input
                    type="checkbox"
                    checked={!hidden.has(c.key)}
                    disabled={!hidden.has(c.key) && shownCols.length === 1}
                    onChange={() => {
                      const next = new Set(hidden);
                      next.has(c.key) ? next.delete(c.key) : next.add(c.key);
                      setHidden(next);
                    }}
                  />
                  {head(c)}
                </label>
              ))}
            </div>
          )}
        </div>
        <button type="button" className="ad-btn sm" onClick={exportCsv} disabled={!rows.length}>
          <Icon name="upload" size={14} /> Export CSV
        </button>
      </div>
      <div className="ad-table-wrap an-scroll">
        <table className={"ad-table an-table" + (onRow ? " rows-link" : "")}>
          <thead>
            <tr>
              {shownCols.map((c) => (
                <th
                  key={c.key}
                  className={c.kind === "metric" ? "r" : ""}
                  aria-sort={sort.key === c.key ? (sort.desc ? "descending" : "ascending") : "none"}
                >
                  <button
                    type="button"
                    className="an-sort"
                    onClick={() => setSort({ key: c.key, desc: sort.key === c.key ? !sort.desc : c.kind === "metric" })}
                  >
                    {head(c)}
                    {sort.key === c.key && <span aria-hidden="true">{sort.desc ? " ↓" : " ↑"}</span>}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {total && (
              <tr className="an-total">
                {shownCols.map((c, i) =>
                  c.kind === "dim" ? (
                    <td key={c.key}>{i === 0 ? "Total" : ""}</td>
                  ) : (
                    <td key={c.key} className="r ad-num">
                      {format(c.key, value(query, total, c.key))}
                      {compare && <Delta metric={c.key} now={value(query, total, c.key)} before={value(query, totalBefore, c.key)} />}
                    </td>
                  ),
                )}
              </tr>
            )}
            {slice.map((r, ri) => (
              <tr key={r.d.join("|") + ri} onClick={onRow && (() => onRow(r))}>
                {shownCols.map((c) => {
                  if (c.kind === "dim") {
                    const v = r.d[c.index] || "(not set)";
                    return (
                      <td key={c.key} data-label={head(c)} className="an-dim">
                        {c.render ? c.render(v, r) : v}
                      </td>
                    );
                  }
                  const v = value(query, r, c.key);
                  return (
                    <td key={c.key} data-label={head(c)} className="r ad-num">
                      {barMetric === c.key && barMax > 0 && <span className="an-cell-bar" style={{ width: `${((v ?? 0) / barMax) * 100}%` }} />}
                      <span className="an-cell-value">{format(c.key, v)}</span>
                      {compare && r.c !== undefined && <Delta metric={c.key} now={v} before={r.c ? value(query, { m: r.c }, c.key) : null} />}
                    </td>
                  );
                })}
              </tr>
            ))}
            {!slice.length && (
              <tr>
                <td colSpan={shownCols.length} className="an-empty-row">
                  {query.rows.length ? "No rows match your search." : "No data for this period."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="an-pager">
        <label>
          Rows per page{" "}
          <select
            className="ad-select sm"
            value={size}
            onChange={(e) => {
              setSize(Number(e.target.value));
              setPage(0);
            }}
          >
            {[10, 25, 50, 100].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <span className="ad-muted">
          {rows.length ? `${at * size + 1}–${Math.min(rows.length, at * size + size)} of ${rows.length}` : "0 of 0"}
        </span>
        <button type="button" className="ad-btn sm ghost" disabled={at === 0} onClick={() => setPage(at - 1)} aria-label="Previous page">
          <Icon name="back" size={14} />
        </button>
        <button type="button" className="ad-btn sm ghost" disabled={at >= pages - 1} onClick={() => setPage(at + 1)} aria-label="Next page">
          <Icon name="chevron" size={14} />
        </button>
      </div>
    </div>
  );
}

/** "▲ 12.3%" in good/bad colour, where good depends on the metric (fewer refunds is good). */
export function Delta({ metric, now, before }: { metric: string; now?: number; before?: number | null }) {
  const ch = change(now, before);
  if (ch === null) return <small className="an-delta none">—</small>;
  const flat = Math.abs(ch) < 0.0005;
  const goodUp = METRICS[metric]?.up !== false;
  const good = flat ? "flat" : ch > 0 === goodUp ? "good" : "bad";
  return (
    <small className={"an-delta " + good} title={`Was ${format(metric, before ?? undefined)}`}>
      {flat ? "0.0%" : `${ch > 0 ? "▲" : "▼"} ${Math.abs(ch * 100).toFixed(1)}%`}
    </small>
  );
}
