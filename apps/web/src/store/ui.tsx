import React, { useEffect, useRef, useState } from "react";
import { type Product, api, isVideo, money } from "../lib";
import { useStore, useWishlist, wishlist } from "./context";
import { useTilt } from "./motion";

const paths: Record<string, string> = {
  menu: "M3 7h18M3 12h18M3 17h12",
  close: "M6 6l12 12M18 6L6 18",
  search: "M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15zM16 16l5 5",
  user: "M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM4 21c1.2-4 4.3-6 8-6s6.8 2 8 6",
  bag: "M5 8h14l-1.2 12.1a1 1 0 0 1-1 .9H7.2a1 1 0 0 1-1-.9L5 8zM9 8V6.5a3 3 0 0 1 6 0V8",
  heart:
    "M12 20s-7.5-4.6-9.2-9.3C1.7 7.5 3.8 4.5 7 4.5c2 0 3.4 1.1 5 3 1.6-1.9 3-3 5-3 3.2 0 5.3 3 4.2 6.2C19.5 15.4 12 20 12 20z",
  eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  arrow: "M4 12h16M14 6l6 6-6 6",
  arrowLeft: "M20 12H4M10 6l-6 6 6 6",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  truck:
    "M2 6h12v10H2zM14 9h4l4 4v3h-8M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  shield: "M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z",
  chat: "M4 5h16v11H8l-4 4z",
  sparkle: "M12 3l1.6 5.4L19 10l-5.4 1.6L12 17l-1.6-5.4L5 10l5.4-1.6z",
  zoom: "M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15zM16 16l5 5M10.5 7.5v6M7.5 10.5h6",
  instagram:
    "M4 8a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM17 7h.01",
  check: "M5 12l5 5L20 7",
};
export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg
      className="i"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export const cssVar = (name: string, value: number | string) =>
  ({ [name]: value }) as React.CSSProperties;

/** Collections shown across the storefront. Images are the existing demo photography. */
export const collections: { name: string; image: string; blurb: string }[] = [
  { name: "Bridal jewellery", image: "/assets/product-12.webp", blurb: "Heirloom-inspired sets for the day you'll remember." },
  { name: "Jhumkas", image: "/assets/product-1.webp", blurb: "Temple domes, ruby drops and the music of tiny bells." },
  { name: "Necklaces and sets", image: "/assets/product-2.webp", blurb: "Statement collars and delicate layers." },
  { name: "Earrings", image: "/assets/product-4.webp", blurb: "From quiet studs to chandbalis that catch the light." },
  { name: "Bangles and bracelets", image: "/assets/product-3.webp", blurb: "Stacked, gifted, worn every day." },
  { name: "Rings", image: "/assets/product-11.webp", blurb: "Small, brilliant and entirely yours." },
];
export const shopHref = (category: string) =>
  "#/shop?category=" + encodeURIComponent(category);

/* Category cover photos set in admin replace the default collection images. Fetched once. */
type LiveCategory = { name: string; image: string };
let liveCategories: Promise<LiveCategory[]> | null = null;
/** The store's categories that have products, with cover photos. Fetched once per visit. */
export function loadLiveCategories() {
  liveCategories ??= api<LiveCategory[] | string[]>("/categories?detail=1")
    .then((list) => list.map((c) => (typeof c === "string" ? { name: c, image: "" } : c)))
    .catch(() => []);
  return liveCategories;
}
export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/**
 * The storefront collections matched to the store's real categories, ignoring case: each takes
 * the stored spelling (so links filter correctly) and any admin-uploaded cover photo.
 */
export function useCollections() {
  const [list, setList] = useState(collections);
  useEffect(() => {
    let live = true;
    loadLiveCategories().then(
      (cats) =>
        live &&
        setList(
          collections.map((c) => {
            const match = cats.find((x) => sameName(x.name, c.name));
            return match ? { ...c, name: match.name, image: match.image || c.image } : c;
          }),
        ),
    );
    return () => {
      live = false;
    };
  }, []);
  return list;
}

/** The 600px "-sm" twin of a still photo (bundled or uploaded). GIFs, videos and SVGs have none. */
export const smallOf = (src: string) =>
  /^\/(?:assets|uploads)\/[\w.-]+\.(?:webp|jpe?g|png)$/i.test(src) && !/-sm\.\w+$/.test(src)
    ? src.replace(/\.(\w+)$/, "-sm.$1") + fresh(src)
    : "";
/* Browsers were told to keep the old full-size "-sm" uploads for a year; this asks again. */
const fresh = (src: string) => (src.startsWith("/uploads/") ? "?v=2" : "");
/** The photo for large slots: for an upload, its "-lg" address, which the server keeps light. */
const largeOf = (src: string) => (src.startsWith("/uploads/") ? src.replace(/\.(\w+)$/, "-lg.$1") : src);
/**
 * srcSet/sizes for a photo: the browser downloads the small version where the photo is shown
 * small, and the full one only for large slots or sharp screens. `sizes` is the displayed width.
 */
export const responsive = (src: string, sizes: string) => {
  const sm = smallOf(src);
  return sm ? { srcSet: `${sm} 600w, ${largeOf(src)} 1200w`, sizes } : {};
};

/** A photo, or a silent looping video, for any media path. Pass `sizes` to allow the small photo. */
export function Media({
  src,
  alt = "",
  className,
  lazy = true,
  sizes,
  priority = false,
  ...rest
}: {
  src: string;
  alt?: string;
  className?: string;
  lazy?: boolean;
  sizes?: string;
  /** For the first visible image: fetch it before others. */
  priority?: boolean;
} & Record<`data-${string}`, string | number>) {
  return isVideo(src) ? (
    <video
      src={src}
      className={className}
      muted
      loop
      playsInline
      autoPlay
      preload="metadata"
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
      {...rest}
    />
  ) : (
    <img
      src={src}
      alt={alt}
      className={className}
      loading={lazy ? "lazy" : undefined}
      decoding="async"
      {...(priority ? { fetchPriority: "high" as const } : {})}
      {...(sizes ? responsive(src, sizes) : {})}
      {...rest}
    />
  );
}

/** Whole-number discount, rounded down so an offer is never overstated. 0 when not on offer. */
export const percentOff = (p: Product) =>
  p.salePrice != null ? Math.floor((1 - p.salePrice / p.price) * 100 + 1e-9) : 0;

export function Price({ p, large }: { p: Product; large?: boolean }) {
  return (
    <span className={"price" + (large ? " large" : "")}>
      <span>{money(p.salePrice ?? p.price)}</span>
      {p.salePrice != null && <del>{money(p.price)}</del>}
    </span>
  );
}

export function HeartButton({ p, className = "" }: { p: Product; className?: string }) {
  const saved = useWishlist().some((x) => x.id === p.id);
  return (
    <button
      type="button"
      className={"heart " + className + (saved ? " on" : "")}
      aria-pressed={saved}
      aria-label={saved ? `Remove ${p.name} from wishlist` : `Save ${p.name} to wishlist`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        wishlist.toggle(p);
      }}
    >
      <Icon name="heart" size={18} />
    </button>
  );
}

/** Every photo and video of a product, main image first (the product page gallery). */
export const productMedia = (p: Product) => [
  p.image,
  ...String(p.gallery || "").split("|").map((s) => s.trim()).filter(Boolean),
];
/** Photos only: for card hover swaps, quick view and other still-image spots. */
export const galleryOf = (p: Product) => productMedia(p).filter((s) => !isVideo(s));

export function ProductCard({ p, index = 0 }: { p: Product; index?: number }) {
  const { add, quickView } = useStore();
  const media = useRef<HTMLAnchorElement>(null);
  useTilt(media, 5);
  const alt = galleryOf(p)[1];
  return (
    <article className="pcard reveal" style={cssVar("--i", index % 4)}>
      <a ref={media} href={"#/product/" + p.id} className="pcard-media" aria-label={p.name}>
        <img src={p.image} alt="" loading="lazy" decoding="async" className="pcard-img" {...responsive(p.image, "(max-width: 760px) 50vw, 25vw")} />
        {alt && <img src={alt} alt="" loading="lazy" decoding="async" className="pcard-img alt" {...responsive(alt, "(max-width: 760px) 50vw, 25vw")} />}
        <span className="pcard-glare" aria-hidden="true" />
        <span className="pcard-tags">
          {p.stock === 0 ? (
            <span className="tag">Sold out</span>
          ) : p.salePrice != null ? (
            <span className="tag gold">Offer</span>
          ) : null}
          {p.isDemo && <span className="tag ghost">Demo</span>}
        </span>
      </a>
      <HeartButton p={p} className="pcard-heart" />
      <div className="pcard-actions">
        <button type="button" onClick={() => quickView(p)}>
          <Icon name="eye" size={16} /> Quick view
        </button>
        <button type="button" disabled={!p.stock} onClick={() => add(p)}>
          <Icon name="bag" size={16} /> {p.stock ? "Add to bag" : "Sold out"}
        </button>
      </div>
      <div className="pcard-info">
        <p className="pcard-cat">{p.category}</p>
        <h3>
          <a href={"#/product/" + p.id}>{p.name}</a>
        </h3>
        <Price p={p} />
      </div>
    </article>
  );
}

export function SkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="pgrid" role="status" aria-label="Loading pieces">
      {Array.from({ length: count }, (_, i) => (
        <div className="pcard-skeleton" key={i} style={cssVar("--i", i)}>
          <span />
          <span />
          <span />
        </div>
      ))}
    </div>
  );
}

/** Modal shell with focus handling and Escape to close. */
export function Dialog({
  label,
  onClose,
  className = "",
  children,
}: {
  label: string;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>("[data-autofocus], button, a, input")?.focus();
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && panel.current) {
        const f = [...panel.current.querySelectorAll<HTMLElement>(
          "a[href], button:not(:disabled), input, select, textarea",
        )];
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [onClose]);
  return (
    <div className={"dialog " + className}>
      <button className="dialog-scrim" tabIndex={-1} aria-label="Close" onClick={onClose} />
      <div className="dialog-panel" role="dialog" aria-modal="true" aria-label={label} ref={panel}>
        <button className="icon-btn dialog-close" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
        {children}
      </div>
    </div>
  );
}

export function QuickView({ p, onClose }: { p: Product; onClose: () => void }) {
  const { add } = useStore();
  const [q, setQ] = useState(1);
  const [img, setImg] = useState(p.image);
  const max = Math.min(20, p.stock);
  const images = galleryOf(p);
  return (
    <Dialog label={`Quick view: ${p.name}`} onClose={onClose} className="qv">
      <div className="qv-media">
        <img src={img} alt={p.name} {...responsive(img, "(max-width: 760px) 90vw, 40vw")} />
        {images.length > 1 && (
          <div className="qv-thumbs">
            {images.map((src, i) => (
              <button
                key={src}
                aria-label={`Image ${i + 1}`}
                aria-pressed={img === src}
                onClick={() => setImg(src)}
              >
                <img src={src} alt="" {...responsive(src, "80px")} />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="qv-info">
        <p className="eyebrow">{p.category}</p>
        <h2>{p.name}</h2>
        <Price p={p} large />
        {p.isDemo && (
          <p className="note">Demonstration listing: photo and details are illustrative.</p>
        )}
        <p className="qv-desc">{p.description}</p>
        <p className={"stock " + (p.stock ? "" : "out")}>
          <i aria-hidden="true" />
          {p.stock === 0 ? "Currently sold out" : p.stock <= 5 ? `Only ${p.stock} left` : "In stock"}
        </p>
        <div className="buy-row">
          <Stepper value={q} max={max} onChange={setQ} label={p.name} />
          <button
            className="btn primary grow"
            disabled={!p.stock}
            data-autofocus
            onClick={() => {
              add(p, q);
              onClose();
            }}
          >
            Add to bag
          </button>
          <HeartButton p={p} className="boxed" />
        </div>
        <a className="link-arrow" href={"#/product/" + p.id} onClick={onClose}>
          View full details <Icon name="arrow" size={16} />
        </a>
      </div>
    </Dialog>
  );
}

export function Stepper({
  value,
  max,
  onChange,
  label,
}: {
  value: number;
  max: number;
  onChange: (n: number) => void;
  label: string;
}) {
  return (
    <div className="stepper" role="group" aria-label={`Quantity for ${label}`}>
      <button
        type="button"
        aria-label="Decrease quantity"
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
      >
        <Icon name="minus" size={16} />
      </button>
      <output aria-live="polite">{value}</output>
      <button
        type="button"
        aria-label="Increase quantity"
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}

export function SearchOverlay({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Product[] | null>(null);
  useEffect(() => {
    const term = q.trim();
    if (!term) return setResults(null);
    let live = true;
    const t = setTimeout(() => {
      api<{ items: Product[] }>("/products?" + new URLSearchParams({ search: term, pageSize: "6" }))
        .then((d) => live && setResults(d.items))
        .catch(() => live && setResults([]));
    }, 180);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);
  return (
    <Dialog label="Search" onClose={onClose} className="search">
      <form
        className="search-form"
        onSubmit={(e) => {
          e.preventDefault();
          location.hash = "/shop?search=" + encodeURIComponent(q.trim());
          onClose();
        }}
      >
        <Icon name="search" size={26} />
        <input
          data-autofocus
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search jewellery, collections or SKU"
          aria-label="Search jewellery"
        />
      </form>
      {results === null ? (
        <div className="search-suggest">
          <p className="eyebrow">Explore collections</p>
          <div className="chip-row">
            {collections.map((c) => (
              <a key={c.name} className="chip" href={shopHref(c.name)} onClick={onClose}>
                {c.name}
              </a>
            ))}
          </div>
        </div>
      ) : results.length ? (
        <div className="search-results">
          {results.map((p) => (
            <a key={p.id} href={"#/product/" + p.id} onClick={onClose} className="search-hit">
              <img src={p.image} alt="" {...responsive(p.image, "80px")} />
              <span>
                <small>{p.category}</small>
                <b>{p.name}</b>
                <Price p={p} />
              </span>
            </a>
          ))}
        </div>
      ) : (
        <p className="search-empty">No pieces match “{q.trim()}”. Try a collection name.</p>
      )}
    </Dialog>
  );
}

export function SectionHead({
  eyebrow,
  title,
  children,
  align = "left",
}: {
  eyebrow: string;
  title: React.ReactNode;
  children?: React.ReactNode;
  align?: "left" | "center";
}) {
  return (
    <div className={"section-head reveal " + align}>
      <p className="eyebrow">{eyebrow}</p>
      <h2>{title}</h2>
      {children}
    </div>
  );
}
