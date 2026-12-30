import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type Order, type Product, isVideo, mediaPathRe, shrinkImage, uploadFile } from "../lib";

const paths: Record<string, string> = {
  overview: "M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z",
  orders:
    "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3",
  products:
    "M6 3h12l3 6-9 12L3 9zM3 9h18M9 3l3 6 3-6M12 9v12",
  inventory:
    "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10",
  categories: "M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  reports: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  payments:
    "M3 6h18v12H3zM3 10h18M7 15h4",
  settings:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  store: "M3 9l1.5-5h15L21 9M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v7h14v-7M10 20v-5h4v5",
  search: "M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15zM16 16l5 5",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6L6 18",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  chevron: "M9 6l6 6-6 6",
  back: "M15 6l-6 6 6 6",
  logout: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11",
  alert: "M12 9v4M12 17h.01M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  check: "M5 12l5 5L20 7",
  edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c.8-3.5 3.6-6 7-6s6.2 2.5 7 6M16 3.5a4 4 0 0 1 0 7.5M18 15c2 .8 3.5 3 4 6",
  revenue: "M7 4h10M7 8h10M7 4c4 0 6 2 6 4s-2 4-6 4h-1l8 8",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  shipping: "M3 6h11v10H3zM14 9h4l3 3v4h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  truck: "M3 6h11v10H3zM14 9h4l3 3v4h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
  customers: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4.2-6 8-6s7 2 8 6",
  upload: "M12 16V4M7 9l5-5 5 5M4 16v4h16v-4",
  play: "M8 5v14l11-7z",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  cash: "M3 7h18v10H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 10v4M18 10v4",
  analytics: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  coupons: "M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM10 7v2M10 11v2M10 15v2",
  marketing: "M4 10v4h3l6 4V6L7 10zM16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11",
};

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg
      className="ad-i"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export const STATUSES = [
  "PendingManualConfirmation",
  "PendingPayment",
  "Confirmed",
  "Processing",
  "Shipped",
  "Delivered",
  "Returned",
  "Cancelled",
] as const;

const statusInfo: Record<string, [label: string, tone: string]> = {
  PendingPayment: ["Awaiting payment", "warn"],
  PendingManualConfirmation: ["Needs confirmation", "warn"],
  Confirmed: ["Confirmed", "info"],
  Processing: ["Processing", "info"],
  Shipped: ["Shipped", "accent"],
  Delivered: ["Delivered", "good"],
  Returned: ["Returned", "muted"],
  Cancelled: ["Cancelled", "muted"],
};
export const statusLabel = (s: string) => statusInfo[s]?.[0] || s;
/** Delivered COD/manual orders whose cash has not been recorded yet. */
export const cashPending = (o: Order) =>
  o.status === "Delivered" &&
  o.paymentStatus === "Unpaid" &&
  (o.paymentMode || "manual") !== "razorpay";
export const needsAction = (o: Order) =>
  o.status === "PendingManualConfirmation" ||
  (o.status === "Cancelled" && o.paymentStatus === "RefundRequired") ||
  cashPending(o);

/** The status changes the server allows from each state, in the order they are offered. */
export const nextSteps: Record<string, [status: string, label: string][]> = {
  PendingPayment: [["Cancelled", "Cancel order"]],
  PendingManualConfirmation: [
    ["Confirmed", "Confirm order"],
    ["Cancelled", "Cancel order"],
  ],
  Confirmed: [
    ["Processing", "Start processing"],
    ["Cancelled", "Cancel order"],
  ],
  Processing: [
    ["Shipped", "Mark as shipped"],
    ["Cancelled", "Cancel order"],
  ],
  Shipped: [
    ["Delivered", "Mark as delivered"],
    ["Returned", "Mark as returned"],
  ],
};

export function StatusPill({ status }: { status: string }) {
  const [label, tone] = statusInfo[status] || [status, "muted"];
  return <span className={"ad-pill " + tone}>{label}</span>;
}

const paymentInfo: Record<string, [string, string]> = {
  Paid: ["Paid", "good"],
  Unpaid: ["Unpaid", "muted"],
  RefundRequired: ["Refund due", "bad"],
  Refunded: ["Refunded", "muted"],
};
export function PaymentPill({ status, order }: { status: string; order?: Order }) {
  if (order && cashPending(order))
    return <span className="ad-pill warn">Cash pending</span>;
  const [label, tone] = paymentInfo[status] || [status, "muted"];
  return <span className={"ad-pill " + tone}>{label}</span>;
}
export const paymentModeLabel = (m?: string) =>
  m === "razorpay"
    ? "Razorpay"
    : m === "cod"
      ? "Cash on delivery"
      : "Manual request";

export const LOW_STOCK = 5;
export function StockPill({ p }: { p: Product }) {
  if (p.stock === 0) return <span className="ad-pill bad">Out of stock</span>;
  if (p.stock <= LOW_STOCK)
    return <span className="ad-pill warn">{p.stock} left</span>;
  return <span className="ad-pill muted">{p.stock} in stock</span>;
}

export const shortId = (id: string) => "#" + id.slice(0, 8).toUpperCase();
export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + " min ago";
  if (s < 86400) return Math.floor(s / 3600) + " h ago";
  if (s < 86400 * 7) return Math.floor(s / 86400) + " d ago";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

export function Toggle({
  name,
  checked,
  defaultChecked,
  onChange,
  label,
  hint,
}: {
  name?: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="ad-toggle">
      <input
        type="checkbox"
        role="switch"
        name={name}
        checked={checked}
        defaultChecked={defaultChecked}
        onChange={onChange && ((e) => onChange(e.target.checked))}
      />
      <span className="ad-switch" aria-hidden="true" />
      <span>
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}

export function Card({
  title,
  action,
  children,
  className = "",
  pad = true,
}: {
  title?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  pad?: boolean;
}) {
  return (
    <section className={"ad-card " + className}>
      {(title || action) && (
        <header className="ad-card-head">
          {title && <h2>{title}</h2>}
          {action}
        </header>
      )}
      <div className={pad ? "ad-card-body" : ""}>{children}</div>
    </section>
  );
}

export function EmptyState({
  icon,
  title,
  children,
}: {
  icon: string;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="ad-empty">
      <span className="ad-empty-icon">
        <Icon name={icon} size={22} />
      </span>
      <h3>{title}</h3>
      {children}
    </div>
  );
}

/** A modal dialog: Escape and the backdrop close it, and focus starts on its first button. */
export function Dialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>("input, select, textarea, button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [onClose]);
  // Portalled into the admin root: outside any form on the page, inside the admin's styles.
  return createPortal(
    <div className="ad-dialog-wrap">
      <button className="ad-dialog-scrim" tabIndex={-1} aria-label="Close" onClick={onClose} />
      <div className="ad-dialog" role="dialog" aria-modal="true" aria-label={title} ref={box}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>,
    document.querySelector(".adm") || document.body,
  );
}

/** Shows an image or a looping silent video for a media path. */
export function MediaPreview({ src, alt = "" }: { src: string; alt?: string }) {
  return isVideo(src) ? (
    <video src={src} muted loop playsInline autoPlay aria-label={alt || undefined} />
  ) : (
    <img src={src} alt={alt} loading="lazy" />
  );
}

type Pending = { id: number; name: string; progress: number };
/**
 * Upload and arrange media. The first item is the "main" one when `mainLabel` is given.
 * `kinds` limits the picker; the server re-checks every file's type from its bytes.
 */
export function MediaUploader({
  value,
  onChange,
  max = 12,
  kinds = "media",
  mainLabel,
  label = "Add photos or videos",
  catalogCopy = false,
}: {
  value: string[];
  onChange: (paths: string[]) => void;
  max?: number;
  kinds?: "image" | "media";
  mainLabel?: string;
  label?: string;
  /** Also store a JPEG copy of each photo for the Meta product catalogue (which rejects WebP). */
  catalogCopy?: boolean;
}) {
  const [pending, setPending] = useState<Pending[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const [typed, setTyped] = useState("");
  const latest = useRef(value);
  latest.current = value;
  const accept =
    kinds === "image"
      ? "image/jpeg,image/png,image/webp,image/gif"
      : "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm";
  const room = max - value.length - pending.length;
  const add = async (files: File[]) => {
    setErrors([]);
    const chosen = files.slice(0, Math.max(0, room));
    if (files.length > chosen.length)
      setErrors([`Only ${max} ${max === 1 ? "file fits" : "files fit"} here.`]);
    await Promise.all(
      chosen.map(async (file) => {
        if (kinds === "image" && file.type.startsWith("video/")) {
          setErrors((e) => [...e, `${file.name}: only images are allowed here.`]);
          return;
        }
        const id = Math.random();
        setPending((p) => [...p, { id, name: file.name, progress: 0 }]);
        try {
          // Photos are shrunk before upload (max 1600px WebP); GIFs and videos go as they are.
          const r = await uploadFile(await shrinkImage(file, 1600), (progress) =>
            setPending((p) => p.map((x) => (x.id === id ? { ...x, progress } : x))),
          );
          // Also store a 600px version for cards and thumbnails. If it fails, the full photo is used.
          const hex = /\/uploads\/([a-f0-9]{32})\.(?:webp|jpg|png)$/.exec(r.path)?.[1];
          if (hex) {
            const small = await shrinkImage(file, 600, 4000, 0.8);
            if (small !== file) await uploadFile(small, undefined, hex).catch(() => {});
            if (catalogCopy) {
              const jpeg = await shrinkImage(file, 1200, 1200, 0.85, "image/jpeg");
              if (jpeg.type === "image/jpeg") await uploadFile(jpeg, undefined, hex, "feed").catch(() => {});
            }
          }
          // Update the ref now: uploads finishing together must not overwrite each other.
          latest.current = [...latest.current, r.path];
          onChange(latest.current);
        } catch (e) {
          setErrors((list) => [...list, `${file.name}: ${(e as Error).message}`]);
        } finally {
          setPending((p) => p.filter((x) => x.id !== id));
        }
      }),
    );
  };
  const move = (i: number, by: number) => {
    const next = [...value];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  return (
    <div className="ad-uploader">
      <ul className="ad-up-grid">
        {value.map((src, i) => (
          <li key={src + i} className="ad-up-item">
            <MediaPreview src={src} />
            {isVideo(src) && (
              <span className="ad-up-badge">
                <Icon name="play" size={12} /> Video
              </span>
            )}
            {mainLabel && i === 0 && <span className="ad-up-badge main">{mainLabel}</span>}
            <span className="ad-up-tools">
              {i > 0 && (
                <button type="button" aria-label="Move earlier" onClick={() => move(i, -1)}>
                  <Icon name="back" size={14} />
                </button>
              )}
              {i < value.length - 1 && (
                <button type="button" aria-label="Move later" onClick={() => move(i, 1)}>
                  <Icon name="chevron" size={14} />
                </button>
              )}
              <button
                type="button"
                aria-label="Remove"
                onClick={() => onChange(value.filter((_, j) => j !== i))}
              >
                <Icon name="close" size={14} />
              </button>
            </span>
          </li>
        ))}
        {pending.map((p) => (
          <li key={p.id} className="ad-up-item loading" aria-label={`Uploading ${p.name}`}>
            <span className="ad-up-progress">
              <i style={{ width: Math.round(p.progress * 100) + "%" }} />
            </span>
            <small>{Math.round(p.progress * 100)}%</small>
          </li>
        ))}
        {room > 0 && (
          <li>
            <label
              className={"ad-up-drop" + (over ? " over" : "")}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                add([...e.dataTransfer.files]);
              }}
            >
              <Icon name="upload" size={20} />
              <span>{label}</span>
              <input
                type="file"
                accept={accept}
                multiple={room > 1}
                onChange={(e) => {
                  add([...(e.target.files || [])]);
                  e.target.value = "";
                }}
              />
            </label>
          </li>
        )}
      </ul>
      <small className="ad-up-hint">
        {kinds === "image" ? "JPG, PNG, WebP or GIF, up to 10 MB." : "JPG, PNG, WebP or GIF up to 10 MB; MP4 or WebM video up to 50 MB."}{" "}
        Drag files here or click to choose.
      </small>
      {errors.map((e) => (
        <p className="ad-inline-error" role="alert" key={e}>
          {e}
        </p>
      ))}
      {room > 0 && (
        <details className="ad-up-path">
          <summary>Use an existing file path instead</summary>
          <span className="ad-row">
            <input
              value={typed}
              placeholder="/assets/product-1.webp"
              onChange={(e) => setTyped(e.target.value.trim())}
            />
            <button
              type="button"
              className="ad-btn sm"
              disabled={!mediaPathRe.test(typed) || (kinds === "image" && isVideo(typed))}
              onClick={() => {
                onChange([...value, typed]);
                setTyped("");
              }}
            >
              Add
            </button>
          </span>
        </details>
      )}
    </div>
  );
}

export function Thumb({ src, size = 40 }: { src?: string; size?: number }) {
  return src && isVideo(src) ? (
    <video className="ad-thumb" src={src} muted playsInline width={size} height={size} />
  ) : src ? (
    <img
      className="ad-thumb"
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
    />
  ) : (
    <span className="ad-thumb" style={{ width: size, height: size }} />
  );
}
