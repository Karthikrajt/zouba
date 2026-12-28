import React, { useEffect, useRef, useState } from "react";
import { type Product, api, money } from "../lib";
import { useStore } from "./context";
import { useParallax, useReveal } from "./motion";
import { mediaListOf, mediaOf } from "../AdminConfiguration";
import {
  Dialog,
  HeartButton,
  Icon,
  Media,
  Price,
  collections,
  cssVar,
  galleryOf,
  percentOff,
  responsive,
  sameName,
  shopHref,
  useCollections,
} from "./ui";

/** Default model photos for the Shop header collage, until the admin uploads their own. */
const shopModelDefaults = ["/assets/shop-model-1.webp", "/assets/shop-model-2.webp", "/assets/shop-model-3.webp"];

const PAGE = 12;
type Cat = { name: string; image: string; count?: number };
const pricePresets: [label: string, min: string, max: string][] = [
  ["Under ₹1,000", "", "999"],
  ["₹1,000 – ₹1,500", "1000", "1500"],
  ["Above ₹1,500", "1500", ""],
];
const sorts: [string, string][] = [
  ["featured", "Featured"],
  ["newest", "Newest"],
  ["price-asc", "Price: low to high"],
  ["price-desc", "Price: high to low"],
  ["discount", "Biggest discount"],
];
const readDensity = () => {
  try {
    return localStorage.getItem("zouba-grid") === "3" ? 3 : 4;
  } catch {
    return 4;
  }
};

/** Listing card: image-led, with add-to-bag sliding up over the photo. */
export function ShopCard({ p, index = 0 }: { p: Product; index?: number }) {
  const { add, quickView } = useStore();
  const alt = galleryOf(p)[1];
  const off = percentOff(p);
  return (
    <article className="lc reveal" style={cssVar("--i", index % 4)}>
      <div className="lc-media">
        <a href={"#/product/" + p.id} aria-label={p.name} className="lc-link">
          <img src={p.image} alt="" loading="lazy" decoding="async" className="lc-img" {...responsive(p.image, "(max-width: 760px) 50vw, 25vw")} />
          {alt && <img src={alt} alt="" loading="lazy" decoding="async" className="lc-img alt" {...responsive(alt, "(max-width: 760px) 50vw, 25vw")} />}
        </a>
        <span className="lc-tags">
          {p.stock === 0 ? (
            <span className="tag">Sold out</span>
          ) : off > 0 ? (
            <span className="tag gold">−{off}%</span>
          ) : p.stock <= 5 ? (
            <span className="tag">Only {p.stock} left</span>
          ) : null}
          {p.isDemo && <span className="tag ghost">Demo</span>}
        </span>
        <div className="lc-side">
          <HeartButton p={p} className="lc-round" />
          <button className="lc-round" aria-label={`Quick view ${p.name}`} onClick={() => quickView(p)}>
            <Icon name="eye" size={18} />
          </button>
        </div>
        <button className="lc-add" disabled={!p.stock} onClick={() => add(p)}>
          {p.stock ? (
            <>
              <Icon name="bag" size={16} /> Add to bag
            </>
          ) : (
            "Sold out"
          )}
        </button>
      </div>
      <a href={"#/product/" + p.id} className="lc-info">
        <small>{p.category}</small>
        <h3>{p.name}</h3>
        <Price p={p} />
      </a>
    </article>
  );
}

export function Shop() {
  const params = new URLSearchParams(location.hash.split("?")[1]);
  const root = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState(params.get("search") || "");
  const [category, setCategory] = useState(params.get("category") || "");
  const [offers, setOffers] = useState(params.get("offers") === "1");
  const [sort, setSort] = useState(params.get("sort") || "featured");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Product[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [cats, setCats] = useState<Cat[]>(collections.map((c) => ({ name: c.name, image: c.image })));
  const [all, setAll] = useState<number | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [density, setDensity] = useState<3 | 4>(readDensity);
  const [searchOpen, setSearchOpen] = useState(!!search);

  // Collections with live counts and a cover image for those without one.
  useEffect(() => {
    let live = true;
    (async () => {
      // Category covers (uploaded in admin) win over the default collection images.
      const detail = await api<{ name: string; image: string }[] | string[]>("/categories?detail=1").catch(() => []);
      const covers = Object.fromEntries(
        detail.filter((c): c is { name: string; image: string } => typeof c === "object").map((c) => [c.name, c.image]),
      );
      const liveNames = detail.map((c) => (typeof c === "string" ? c : c.name));
      const names = [
        ...collections.map((c) => liveNames.find((n) => sameName(n, c.name)) || c.name),
        ...liveNames.filter((n) => !collections.some((c) => sameName(c.name, n))),
      ];
      const rows = await Promise.all(
        names.map(async (name) => {
          const d = await api<{ items: Product[]; total: number }>(
            "/products?" + new URLSearchParams({ category: name, pageSize: "1" }),
          ).catch(() => null);
          const known = collections.find((c) => sameName(c.name, name));
          return { name, image: covers[name] || known?.image || d?.items[0]?.image || "/assets/product-1.webp", count: d?.total };
        }),
      );
      if (live) setCats(rows.filter((r) => r.count !== 0));
      const everything = await api<{ total: number }>("/products?pageSize=1").catch(() => null);
      if (live && everything) setAll(everything.total);
    })();
    return () => {
      live = false;
    };
  }, []);

  // Results: page 1 replaces, later pages append ("Load more").
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError("");
    const t = setTimeout(() => {
      const q = new URLSearchParams({ search, category, sort, page: String(page), pageSize: String(PAGE) });
      if (min) q.set("min", min);
      if (max) q.set("max", max);
      if (offers) q.set("offers", "1");
      api<{ items: Product[]; total: number }>("/products?" + q)
        .then((d) => {
          if (!live) return;
          setItems((prev) => (page === 1 ? d.items : [...prev, ...d.items.filter((x) => !prev.some((p) => p.id === x.id))]));
          setTotal(d.total);
        })
        .catch((e) => live && setError(e.message))
        .finally(() => live && setLoading(false));
    }, page === 1 ? 180 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [search, category, offers, sort, min, max, page, retry]);

  useEffect(() => {
    // Keep filters shareable without a hashchange (which would remount this view).
    const q = new URLSearchParams();
    if (category) q.set("category", category);
    if (offers) q.set("offers", "1");
    if (sort !== "featured") q.set("sort", sort);
    const qs = q.toString();
    history.replaceState(null, "", "#/shop" + (qs ? "?" + qs : ""));
  }, [category, offers, sort]);
  useReveal(root, [items.length]);
  useParallax(root);

  const set = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setPage(1);
  };
  const clearAll = () => {
    setCategory("");
    setOffers(false);
    setSearch("");
    setMin("");
    setMax("");
    setPage(1);
  };
  const pickDensity = (d: 3 | 4) => {
    setDensity(d);
    try {
      localStorage.setItem("zouba-grid", String(d));
    } catch {}
  };
  const { content } = useStore();
  const current = useCollections().find((c) => sameName(c.name, category));
  const preset = pricePresets.find(([, a, b]) => a === min && b === max);
  const chips: [string, () => void][] = [
    ...(category ? [[category, () => set(setCategory)("")] as [string, () => void]] : []),
    ...(offers ? [["On offer", () => set(setOffers)(false)] as [string, () => void]] : []),
    ...(search ? [[`“${search}”`, () => set(setSearch)("")] as [string, () => void]] : []),
    ...(min || max
      ? [[preset ? preset[0] : `${min ? money(Number(min)) : "₹0"} – ${max ? money(Number(max)) : "any"}`, () => { setMin(""); setMax(""); setPage(1); }] as [string, () => void]]
      : []),
  ];
  const unfiltered = !category && !offers && !search && !min && !max;
  // Model photos (Settings → Homepage), with the collection's cover leading on a category page.
  const models = mediaListOf(content.shopModels, shopModelDefaults);
  const heroImages = current
    ? [current.image, models[0], models[1] || models[0]]
    : [models[0], models[1] || models[0], models[2] || models[0]];

  return (
    <div className="lst" ref={root}>
      {/* ---------- Editorial header ---------- */}
      <section className="lst-hero">
        <div className="lst-hero-copy">
          <nav className="crumbs rise" aria-label="Breadcrumb">
            <a href="#/">Home</a>
            <span>/</span>
            {category ? (
              <>
                <button className="text-crumb" onClick={() => set(setCategory)("")}>
                  Shop
                </button>
                <span>/</span>
                <span aria-current="page">{category}</span>
              </>
            ) : (
              <span aria-current="page">Shop</span>
            )}
          </nav>
          <h1 className="rise" style={cssVar("--d", "0.08s")}>
            {category ? (
              category
            ) : offers ? (
              <>
                Offer <em>Zone</em>
              </>
            ) : (
              <>
                The <em>Collection</em>
              </>
            )}
          </h1>
          <p className="rise" style={cssVar("--d", "0.16s")}>
            {current
              ? current.blurb
              : offers
              ? "Pieces at a special price, while stocks last."
              : "Temple gold, ruby drops and pearls, chosen for festive mornings and every evening in between."}
          </p>
          <p className="lst-count rise" style={cssVar("--d", "0.24s")}>
            {total ?? "—"} {total === 1 ? "piece" : "pieces"}
            {category ? " in this collection" : ""}
          </p>
        </div>
        <div className="lst-hero-art" aria-hidden="true">
          {heroImages.map((src, i) => (
            <span key={src + i} className={"art a" + i} data-speed={[0.05, -0.04, 0.09][i]}>
              <Media src={src} lazy={false} sizes="(max-width: 760px) 45vw, 22vw" />
            </span>
          ))}
        </div>
      </section>

      {/* ---------- Collection rail ---------- */}
      <section className="rail-wrap" aria-label="Shop by collection">
        <div className="rail">
          <button className="rail-item" aria-pressed={!category} onClick={() => set(setCategory)("")}>
            <span className="rail-img all">
              <Icon name="sparkle" size={26} />
            </span>
            <b>All jewellery</b>
            <small>{all ?? ""}</small>
          </button>
          {cats.map((c) => (
            <button key={c.name} className="rail-item" aria-pressed={category === c.name} onClick={() => set(setCategory)(c.name)}>
              <span className="rail-img">
                <img src={c.image} alt="" loading="lazy" {...responsive(c.image, "120px")} />
              </span>
              <b>{c.name}</b>
              <small>{c.count ?? ""}</small>
            </button>
          ))}
        </div>
      </section>

      {/* ---------- Toolbar ---------- */}
      <div className="tbar">
        <div className="tbar-in">
          <button className="tbar-btn" onClick={() => setDrawer(true)} aria-haspopup="dialog">
            <FilterIcon /> Filter
            {chips.length > 0 && <b className="tbar-dot">{chips.length}</b>}
          </button>
          <div className={"tbar-search" + (searchOpen ? " open" : "")}>
            <button className="tbar-btn" aria-label="Search the collection" onClick={() => setSearchOpen(true)}>
              <Icon name="search" size={18} />
            </button>
            {searchOpen && (
              <input
                autoFocus={!search}
                type="search"
                value={search}
                placeholder="Search name or SKU"
                aria-label="Search the collection"
                onChange={(e) => set(setSearch)(e.target.value)}
                onBlur={() => !search && setSearchOpen(false)}
              />
            )}
          </div>
          <div className="tbar-chips">
            {chips.map(([label, remove]) => (
              <button key={label} className="pill" onClick={remove} aria-label={`Remove filter ${label}`}>
                {label} <Icon name="close" size={13} />
              </button>
            ))}
            {chips.length > 1 && (
              <button className="text-btn" onClick={clearAll}>
                Clear all
              </button>
            )}
          </div>
          <label className="tbar-sort">
            <span>Sort</span>
            <select value={sort} onChange={(e) => set(setSort)(e.target.value)}>
              {sorts.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <div className="density" role="group" aria-label="Grid size">
            {([3, 4] as const).map((d) => (
              <button key={d} aria-pressed={density === d} aria-label={`${d} per row`} onClick={() => pickDensity(d)}>
                {Array.from({ length: d }, (_, i) => (
                  <i key={i} />
                ))}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ---------- Results ---------- */}
      <div className="lst-body">
        {error ? (
          <div className="empty-state" role="alert">
            <h2>We couldn't load the collection.</h2>
            <p>{error}</p>
            <button className="btn primary" onClick={() => setRetry(retry + 1)}>
              Try again
            </button>
          </div>
        ) : loading && page === 1 ? (
          <div className={"lgrid d" + density} role="status" aria-label="Loading pieces">
            {Array.from({ length: 8 }, (_, i) => (
              <div className="pcard-skeleton" key={i} style={cssVar("--i", i)}>
                <span />
                <span />
                <span />
              </div>
            ))}
          </div>
        ) : !items.length ? (
          <div className="empty-state">
            <span className="spark" aria-hidden="true">✦</span>
            <h2>No pieces match your selection.</h2>
            <p>Try another collection, a different price range or a shorter search.</p>
            <button className="btn primary" onClick={clearAll}>
              Clear all filters
            </button>
          </div>
        ) : (
          <div className={"lgrid d" + density}>
            {items.map((p, i) => (
              <React.Fragment key={p.id}>
                {unfiltered && sort === "featured" && i === density + 1 && <Interlude />}
                <ShopCard p={p} index={i} />
              </React.Fragment>
            ))}
          </div>
        )}
        {total !== null && items.length > 0 && (
          <div className="more">
            <p>
              Showing {items.length} of {total}
            </p>
            <span className="more-bar" aria-hidden="true">
              <i style={{ width: `${(items.length / Math.max(1, total)) * 100}%` }} />
            </span>
            {items.length < total && (
              <button className="btn ghost" disabled={loading} onClick={() => setPage(page + 1)}>
                {loading ? "Loading…" : "Load more pieces"}
              </button>
            )}
          </div>
        )}
      </div>

      {drawer && (
        <FilterDrawer
          onClose={() => setDrawer(false)}
          cats={cats}
          all={all}
          category={category}
          setCategory={set(setCategory)}
          min={min}
          max={max}
          setRange={(a, b) => {
            setMin(a);
            setMax(b);
            setPage(1);
          }}
          search={search}
          setSearch={set(setSearch)}
          total={total}
          clearAll={clearAll}
        />
      )}
    </div>
  );
}

function Interlude() {
  const { content } = useStore();
  return (
    <a className="interlude reveal" href={shopHref("Bridal jewellery")}>
      {/* Settings → Homepage → Bridal Edit banner; a photo, GIF or video. */}
      <Media src={mediaOf(content.bridalImage, "/assets/editorial.webp")} sizes="(max-width: 760px) 100vw, 50vw" />
      <span className="interlude-copy">
        <small>The Bridal Edit</small>
        <strong>
          Heirlooms <em>in the making</em>
        </strong>
        <span className="link-arrow light">
          Explore bridal <Icon name="arrow" size={16} />
        </span>
      </span>
    </a>
  );
}

function FilterIcon() {
  return (
    <svg className="i" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </svg>
  );
}

function FilterDrawer(props: {
  onClose: () => void;
  cats: Cat[];
  all: number | null;
  category: string;
  setCategory: (c: string) => void;
  min: string;
  max: string;
  setRange: (min: string, max: string) => void;
  search: string;
  setSearch: (s: string) => void;
  total: number | null;
  clearAll: () => void;
}) {
  const { onClose, cats, category, setCategory, min, max, setRange, search, setSearch, total, clearAll } = props;
  return (
    <Dialog label="Filter the collection" onClose={onClose} className="drawer-r">
      <div className="fd">
        <header className="fd-head">
          <p className="eyebrow">Refine</p>
          <h2>Filter</h2>
        </header>
        <div className="fd-body">
          <section>
            <h3>Search</h3>
            <label className="fd-search">
              <Icon name="search" size={16} />
              <input
                type="search"
                value={search}
                placeholder="Name or SKU"
                aria-label="Search the collection"
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </section>
          <section>
            <h3>Collection</h3>
            <div className="fd-list" role="radiogroup" aria-label="Collection">
              {[{ name: "", image: "", count: props.all ?? undefined }, ...cats].map((c) => (
                <label key={c.name || "all"} className={"fd-opt" + (category === c.name ? " on" : "")}>
                  <input type="radio" name="fd-cat" checked={category === c.name} onChange={() => setCategory(c.name)} />
                  <span className="fd-radio" aria-hidden="true" />
                  {c.name || "All jewellery"}
                  <small>{c.count ?? ""}</small>
                </label>
              ))}
            </div>
          </section>
          <section>
            <h3>Price</h3>
            <div className="fd-presets">
              {pricePresets.map(([label, a, b]) => (
                <button
                  key={label}
                  className="chip"
                  aria-pressed={min === a && max === b}
                  onClick={() => (min === a && max === b ? setRange("", "") : setRange(a, b))}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="fd-range">
              <label>
                <span>Min ₹</span>
                <input type="number" min="0" inputMode="numeric" value={min} onChange={(e) => setRange(e.target.value, max)} />
              </label>
              <i aria-hidden="true">–</i>
              <label>
                <span>Max ₹</span>
                <input type="number" min="0" inputMode="numeric" value={max} onChange={(e) => setRange(min, e.target.value)} />
              </label>
            </div>
          </section>
        </div>
        <footer className="fd-foot">
          <button className="btn ghost" onClick={clearAll}>
            Clear all
          </button>
          <button className="btn primary grow" onClick={onClose}>
            Show {total ?? ""} {total === 1 ? "piece" : "pieces"}
          </button>
        </footer>
      </div>
    </Dialog>
  );
}
