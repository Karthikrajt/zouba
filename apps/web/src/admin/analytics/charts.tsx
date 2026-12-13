/**
 * Studio analytics charts, plain SVG. Marks: 2px lines, ≤24px bars with a rounded data end,
 * hairline grid, one y-axis. Every chart has a hover/focus tooltip, and every chart's values
 * are also in a table on the same page (several series colours are light on white).
 */
import { useId, useRef, useState } from "react";
import { format, shortDate } from "./data";

type Tip = { x: number; y: number; title: string; lines: { color?: string; dash?: boolean; label: string; value: string }[] } | null;

function Tooltip({ tip }: { tip: Tip }) {
  if (!tip) return null;
  return (
    <div className="an-tip" style={{ left: tip.x, top: tip.y }} role="status">
      <b className="an-tip-title">{tip.title}</b>
      {tip.lines.map((l, i) => (
        <span key={i} className="an-tip-line">
          {l.color && <i className={"an-key" + (l.dash ? " dash" : "")} style={{ borderColor: l.color }} />}
          <strong>{l.value}</strong>
          <small>{l.label}</small>
        </span>
      ))}
    </div>
  );
}

/** Rounds an axis maximum up to a clean number and gives ~4 ticks. */
function ticks(max: number) {
  if (max <= 0) return { top: 1, step: 1 };
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  return { top: Math.ceil(max / step) * step, step };
}

export type Series = { key: string; label: string; color: string; values: number[]; compare?: (number | null)[] };

/** Multi-series line chart over dates, with a crosshair that lists every series at that day. */
export function TrendChart({
  dates,
  compareDates,
  series,
  metric,
  height = 260,
}: {
  dates: Date[];
  compareDates?: (Date | null)[];
  series: Series[];
  metric: string;
  height?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 720,
    H = height,
    L = 52,
    R = 12,
    T = 12,
    B = 28;
  const all = series.flatMap((s) => [...s.values, ...((s.compare || []).filter((v) => v !== null) as number[])]);
  const { top, step } = ticks(Math.max(0, ...all));
  const n = dates.length;
  const x = (i: number) => L + (n <= 1 ? (W - L - R) / 2 : (i / (n - 1)) * (W - L - R));
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const path = (vals: (number | null)[]) =>
    vals.reduce((p, v, i) => (v === null || v === undefined ? p : p + (p && vals[i - 1] !== null ? "L" : "M") + x(i).toFixed(1) + "," + y(v).toFixed(1)), "");
  const every = Math.max(1, Math.ceil(n / 7));
  const pick = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    const px = ((clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - R)) * (n - 1)))));
  };
  const tip: Tip =
    hover === null || !box.current
      ? null
      : {
          x: (x(hover) / W) * box.current.clientWidth,
          y: 8,
          title: shortDate(dates[hover]) + (compareDates?.[hover] ? ` vs ${shortDate(compareDates[hover]!)}` : ""),
          lines: series.flatMap((s) => [
            { color: s.color, label: s.label, value: format(metric, s.values[hover]) },
            ...(s.compare && s.compare[hover] !== null && s.compare[hover] !== undefined
              ? [{ color: s.color, dash: true, label: s.label + " (compare)", value: format(metric, s.compare[hover]!) }]
              : []),
          ]),
        };
  if (!n) return <p className="ad-muted an-empty">No data for this period.</p>;
  return (
    <div
      className="an-chart"
      ref={box}
      tabIndex={0}
      onPointerMove={(e) => pick(e.clientX)}
      onPointerLeave={() => setHover(null)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") setHover((h) => Math.min(n - 1, (h ?? -1) + 1));
        if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? n) - 1));
      }}
      onBlur={() => setHover(null)}
      aria-label={`Trend: ${series.map((s) => s.label).join(", ")}. Use arrow keys to read each day.`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height }} aria-hidden="true">
        {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="an-grid" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" className="an-axis">
              {format(metric, v, true)}
            </text>
          </g>
        ))}
        {dates.map((d, i) =>
          i % every === 0 || i === n - 1 ? (
            <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className="an-axis">
              {shortDate(d)}
            </text>
          ) : null,
        )}
        {series.map((s) =>
          s.compare ? <path key={s.key + "c"} d={path(s.compare)} stroke={s.color} className="an-line compare" vectorEffect="non-scaling-stroke" /> : null,
        )}
        {series.map((s) => (
          <path key={s.key} d={path(s.values)} stroke={s.color} className="an-line" vectorEffect="non-scaling-stroke" />
        ))}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="an-crosshair" vectorEffect="non-scaling-stroke" />}
      </svg>
      {hover !== null && (
        <div className="an-dots">
          {series.map((s) => (
            <i
              key={s.key}
              className="an-dot"
              style={{ left: `${(x(hover) / W) * 100}%`, top: y(s.values[hover] || 0), background: s.color }}
            />
          ))}
        </div>
      )}
      <Tooltip tip={tip} />
    </div>
  );
}

/** Legend that also switches series on and off. */
export function Legend({
  items,
  hidden,
  onToggle,
  compare,
}: {
  items: { key: string; label: string; color: string }[];
  hidden?: Set<string>;
  onToggle?: (key: string) => void;
  compare?: boolean;
}) {
  return (
    <div className="an-legend">
      {items.map((it) =>
        onToggle ? (
          <button
            key={it.key}
            type="button"
            className={"an-legend-item" + (hidden?.has(it.key) ? " off" : "")}
            aria-pressed={!hidden?.has(it.key)}
            onClick={() => onToggle(it.key)}
          >
            <i className="an-key" style={{ borderColor: it.color }} />
            {it.label}
          </button>
        ) : (
          <span key={it.key} className="an-legend-item">
            <i className="an-key" style={{ borderColor: it.color }} />
            {it.label}
          </span>
        ),
      )}
      {compare && (
        <span className="an-legend-item note">
          <i className="an-key dash" style={{ borderColor: "#5f6368" }} />
          Comparison period
        </span>
      )}
    </div>
  );
}

/** Horizontal bars: one per row, value at the tip. */
export function BarList({
  rows,
  metric,
  color = "#257de0",
  onPick,
}: {
  rows: { label: string; value: number; compare?: number | null }[];
  metric: string;
  color?: string;
  onPick?: (label: string) => void;
}) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="ad-muted an-empty">No data for this period.</p>;
  return (
    <ul className="an-bars">
      {rows.map((r) => {
        const content = (
          <>
            <span className="an-bar-label">{r.label}</span>
            <span className="an-bar-track">
              <span className="an-bar" style={{ width: max ? `${Math.max(0.5, (r.value / max) * 100)}%` : 0, background: color }} />
              <span className="an-bar-value">{format(metric, r.value)}</span>
            </span>
          </>
        );
        return (
          <li
            key={r.label}
            title={`${r.label}: ${format(metric, r.value)}${r.compare !== undefined && r.compare !== null ? ` (was ${format(metric, r.compare)})` : ""}`}
          >
            {onPick ? (
              <button type="button" className="an-bar-row" onClick={() => onPick(r.label)}>
                {content}
              </button>
            ) : (
              <div className="an-bar-row">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export type Slice = { label: string; value: number; color: string };
/** Share of a whole. Five slices at most; callers fold the rest into "Other". */
export function Donut({ slices, metric, title }: { slices: Slice[]; metric: string; title: string }) {
  const [active, setActive] = useState<number | null>(null);
  const shown = slices.filter((s) => s.value > 0);
  const total = shown.reduce((n, s) => n + s.value, 0);
  const r = 52,
    c = 2 * Math.PI * r,
    gap = shown.length > 1 ? 2 : 0;
  let offset = 0;
  if (!total) return <p className="ad-muted an-empty">No data for this period.</p>;
  const pct = (v: number) => ((v / total) * 100).toFixed(1) + "%";
  const focus = active === null ? null : shown[active];
  return (
    <div className="an-donut">
      <svg viewBox="0 0 140 140" role="img" aria-label={`${title}: ${shown.map((s) => `${s.label} ${pct(s.value)}`).join(", ")}`}>
        <g transform="rotate(-90 70 70)">
          {shown.map((s, i) => {
            const len = (s.value / total) * c;
            const el = (
              <circle
                key={s.label}
                cx="70"
                cy="70"
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth={active === i ? 22 : 18}
                strokeDasharray={`${Math.max(0.5, len - gap)} ${c}`}
                strokeDashoffset={-offset}
                opacity={active !== null && active !== i ? 0.4 : 1}
                onPointerEnter={() => setActive(i)}
                onPointerLeave={() => setActive(null)}
              />
            );
            offset += len;
            return el;
          })}
        </g>
        <text x="70" y="66" textAnchor="middle" className="an-donut-value">
          {focus ? pct(focus.value) : format(metric, total, true)}
        </text>
        <text x="70" y="84" textAnchor="middle" className="an-donut-label">
          {focus ? focus.label : "Total"}
        </text>
      </svg>
      <ul className="an-donut-legend">
        {shown.map((s, i) => (
          <li key={s.label} onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)}>
            <i className="an-swatch" style={{ background: s.color }} />
            <span>{s.label}</span>
            <b>{pct(s.value)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Folds rows past the first `keep` into "Other", so colours stay in fixed slots. */
export function topWithOther(rows: { label: string; value: number }[], colors: string[], other: string, keep = 4): Slice[] {
  const top = rows.slice(0, keep).map((r, i) => ({ ...r, color: colors[i] }));
  const rest = rows.slice(keep).reduce((n, r) => n + r.value, 0);
  return rest > 0 ? [...top, { label: "Other", value: rest, color: other }] : top;
}

/** Ordered steps (one hue), with conversion from the first step and drop-off from the previous one. */
export function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const first = steps[0]?.value || 0;
  return (
    <ol className="an-funnel">
      {steps.map((s, i) => {
        const prev = i ? steps[i - 1].value : s.value;
        const drop = i && prev ? 1 - s.value / prev : 0;
        return (
          <li key={s.label}>
            <div className="an-funnel-head">
              <span>
                <b>{i + 1}.</b> {s.label}
              </span>
              <span>
                <strong>{format("totalUsers", s.value)}</strong> users · {first ? ((s.value / first) * 100).toFixed(1) : "0.0"}% of step 1
              </span>
            </div>
            <span className="an-funnel-track">
              <span className="an-funnel-bar" style={{ width: first ? `${Math.max(0.5, (s.value / first) * 100)}%` : 0 }} />
            </span>
            {i > 0 && (
              <small className={"an-drop" + (drop > 0.5 ? " high" : "")}>
                {(drop * 100).toFixed(1)}% dropped off after step {i}
              </small>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** A KPI's little trend: the period's daily values as one 2px line. */
export function Sparkline({ values, color = "#257de0" }: { values: number[]; color?: string }) {
  const id = useId();
  if (values.length < 2) return null;
  const max = Math.max(...values),
    min = Math.min(...values);
  const W = 100,
    H = 28;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * W, H - 2 - ((v - min) / (max - min || 1)) * (H - 4)]);
  const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1)).join("");
  return (
    <svg className="an-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.12" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={d + `L${W},${H}L0,${H}Z`} fill={`url(#${id})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** Realtime: active users per minute, oldest on the left. */
export function MinuteColumns({ values }: { values: number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...values);
  return (
    <div className="an-minutes" role="img" aria-label={`Active users per minute, last 30 minutes: ${values.join(", ")}`}>
      {values.map((v, i) => {
        const ago = values.length - 1 - i;
        return (
          <span
            key={i}
            className="an-minute"
            onPointerEnter={() => setHover(i)}
            onPointerLeave={() => setHover(null)}
            title={`${ago === 0 ? "This minute" : ago + " min ago"}: ${v} active users`}
          >
            <span className="an-minute-bar" style={{ height: `${(v / max) * 100}%`, opacity: hover === null || hover === i ? 1 : 0.5 }} />
          </span>
        );
      })}
      <span className="an-minutes-axis">
        <small>30 min ago</small>
        <small>Now</small>
      </span>
    </div>
  );
}
