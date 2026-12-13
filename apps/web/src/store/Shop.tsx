import { useEffect, useRef, useState } from "react";
import { type Product, api, money } from "../lib";
import { useStore, useWishlist, wishlist } from "./context";
import { useParallax, useReveal, useTilt } from "./motion";
import {
  Icon,
  Price,
  ProductCard,
  Media,
  SkeletonGrid,
  collections,
  cssVar,
  responsive,
  shopHref,
  useCollections,
} from "./ui";

/** A short row of pieces, e.g. related products or suggestions in the bag. */
export function MiniGrid({
  exclude = [],
  category = "",
  count = 4,
}: {
  exclude?: number[];
  category?: string;
  count?: number;
}) {
  const [items, setItems] = useState<Product[] | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    const size = String(count + exclude.length + 4);
    const load = async () => {
      const first = category
        ? (await api<{ items: Product[] }>("/products?" + new URLSearchParams({ category, pageSize: size }))).items
        : [];
      const rest = (await api<{ items: Product[] }>("/products?sort=featured&pageSize=" + size)).items;
      const seen = new Set(exclude);
      const list = [...first, ...rest].filter((p) => !seen.has(p.id) && seen.add(p.id)).slice(0, count);
      if (live) setItems(list);
    };
    load().catch(() => live && setItems([]));
    return () => {
      live = false;
    };
  }, [category, count, exclude.join()]);
  useReveal(root, [items]);
  if (items === null) return <SkeletonGrid count={count} />;
  if (!items.length) return null;
  return (
    <div className="pgrid" ref={root}>
      {items.map((p, i) => (
        <ProductCard key={p.id} p={p} index={i} />
      ))}
    </div>
  );
}

export function Collections() {
  const root = useRef<HTMLDivElement>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const rows = useCollections();
  const names = rows.map((c) => c.name).join("|");
  useEffect(() => {
    for (const name of names.split("|"))
      api<{ total: number }>("/products?" + new URLSearchParams({ category: name, pageSize: "1" }))
        .then((d) => setCounts((x) => ({ ...x, [name]: d.total })))
        .catch(() => {});
  }, [names]);
  useReveal(root);
  useParallax(root);
  return (
    <div className="collections" ref={root}>
      <section className="page-hero">
        <p className="eyebrow rise">Collections</p>
        <h1 className="rise" style={cssVar("--d", "0.08s")}>
          A world of <em>little treasures</em>
        </h1>
        <p className="rise lead" style={cssVar("--d", "0.16s")}>
          Six stories, told in gold, rubies and pearls.
        </p>
      </section>
      {rows.map((c, i) => (
        <CollectionRow key={c.name} c={c} index={i} count={counts[c.name]} />
      ))}
    </div>
  );
}
function CollectionRow({
  c,
  index,
  count,
}: {
  c: (typeof collections)[number];
  index: number;
  count?: number;
}) {
  const media = useRef<HTMLAnchorElement>(null);
  useTilt(media, 5);
  return (
    <section className={"coll-row" + (index % 2 ? " flip" : "")}>
      <a ref={media} className="coll-media reveal" href={shopHref(c.name)} aria-label={`Shop ${c.name}`}>
        <Media src={c.image} data-speed="0.06" sizes="(max-width: 760px) 100vw, 50vw" />
        <span className="tile-glare" aria-hidden="true" />
      </a>
      <div className="coll-copy reveal" style={cssVar("--i", 1)}>
        <span className="coll-num">0{index + 1}</span>
        <h2>{c.name}</h2>
        <p>{c.blurb}</p>
        {count !== undefined && (
          <small>
            {count} {count === 1 ? "piece" : "pieces"}
          </small>
        )}
        <a className="btn primary" href={shopHref(c.name)}>
          Explore collection <Icon name="arrow" size={18} />
        </a>
      </div>
    </section>
  );
}

export function Wishlist() {
  const items = useWishlist();
  const { add } = useStore();
  const root = useRef<HTMLDivElement>(null);
  useReveal(root, [items.length]);
  return (
    <div className="wishlist" ref={root}>
      <section className="page-hero">
        <p className="eyebrow rise">Saved for later</p>
        <h1 className="rise" style={cssVar("--d", "0.08s")}>
          Your <em>wishlist</em>
        </h1>
        <p className="rise lead" style={cssVar("--d", "0.16s")}>
          {items.length
            ? `${items.length} ${items.length === 1 ? "piece" : "pieces"} you love. Saved on this device.`
            : "Tap the heart on any piece to keep it here."}
        </p>
      </section>
      <div className="shop-body">
        {items.length ? (
          <div className="wish-grid">
            {items.map((p, i) => (
              <article className="wish reveal" key={p.id} style={cssVar("--i", i % 4)}>
                <a href={"#/product/" + p.id} className="wish-media">
                  <img src={p.image} alt="" loading="lazy" {...responsive(p.image, "200px")} />
                </a>
                <div className="wish-info">
                  <small>{p.category}</small>
                  <h3>
                    <a href={"#/product/" + p.id}>{p.name}</a>
                  </h3>
                  <Price p={p} />
                  <div className="wish-actions">
                    <button className="btn primary sm" disabled={!p.stock} onClick={() => add(p)}>
                      Add to bag
                    </button>
                    <button className="text-btn" onClick={() => wishlist.remove(p.id)}>
                      Remove
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <span className="spark" aria-hidden="true">
              <Icon name="heart" size={28} />
            </span>
            <h2>Nothing saved yet.</h2>
            <p>Your favourites will wait here while you explore.</p>
            <a className="btn primary" href="#/shop">
              Explore the collection <Icon name="arrow" size={18} />
            </a>
          </div>
        )}
        <p className="muted small center">
          Prices and stock shown here were saved with the piece; the latest details are on each product page.
        </p>
      </div>
    </div>
  );
}
