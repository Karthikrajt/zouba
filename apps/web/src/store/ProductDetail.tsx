import { useCallback, useEffect, useRef, useState } from "react";
import { type Product, api, money } from "../lib";
import { rememberViewed, useRecentlyViewed, useStore } from "./context";
import { ShopCard } from "./Listing";
import { reducedMotion, useParallax, useReveal, useTilt } from "./motion";
import { isVideo } from "../lib";
import { track } from "./meta";
import {
  Dialog,
  HeartButton,
  Icon,
  Media,
  Price,
  Stepper,
  cssVar,
  galleryOf,
  productMedia,
  responsive,
  shopHref,
} from "./ui";

export function ProductDetail({ id }: { id: number }) {
  const { add, buy, whatsapp, settings } = useStore();
  const [p, setP] = useState<Product | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState(1);
  const [active, setActive] = useState(0);
  const [showroom, setShowroom] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [miniBar, setMiniBar] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const cta = useRef<HTMLDivElement>(null);
  useTilt(stage, showroom ? 9 : 0);
  useReveal(root, [p]);
  useParallax(root);
  useEffect(() => {
    setP(null);
    setError("");
    setQ(1);
    setActive(0);
    setShowroom(false);
    api<Product>("/products/" + id)
      .then((x) => {
        setP(x);
        rememberViewed(x);
        track("ViewContent", {
          value: x.salePrice ?? x.price,
          content_ids: [x.sku],
          content_type: "product",
        });
      })
      .catch((e) => setError(e.message));
  }, [id]);
  // Slim buy bar once the main "Add to bag" scrolls out of view.
  useEffect(() => {
    const el = cta.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => setMiniBar(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, [p]);
  const magnify = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (showroom || e.pointerType === "touch" || reducedMotion()) return;
      const r = e.currentTarget.getBoundingClientRect();
      e.currentTarget.style.setProperty("--mx", ((e.clientX - r.left) / r.width) * 100 + "%");
      e.currentTarget.style.setProperty("--my", ((e.clientY - r.top) / r.height) * 100 + "%");
    },
    [showroom],
  );

  if (error)
    return (
      <div className="empty-state page-pad" role="alert">
        <h2>This piece couldn't be found.</h2>
        <p>{error}</p>
        <a className="btn primary" href="#/shop">
          Back to the collection
        </a>
      </div>
    );
  if (!p)
    return (
      <div className="pd pd-loading" role="status" aria-label="Loading this piece">
        <div className="pd-top">
          <div className="pd-stage-skel" />
          <div className="pcard-skeleton">
            <span />
            <span />
            <span />
          </div>
        </div>
      </div>
    );

  const images = productMedia(p);
  const src = images[active] || images[0];
  const max = Math.min(20, p.stock);
  const unit = p.salePrice ?? p.price;
  const off = p.salePrice != null ? Math.round((1 - p.salePrice / p.price) * 100) : 0;
  const detailImage = galleryOf(p)[1] || p.image;
  return (
    <div className="pd" ref={root}>
      <div className="pd-top">
        {/* ---------- Gallery ---------- */}
        <div className={"pd-gallery" + (images.length > 1 ? " has-rail" : "")}>
          {images.length > 1 && (
            <div className="pd-rail" role="group" aria-label="Product images">
              {images.map((s, i) => (
                <button
                  key={s}
                  aria-label={isVideo(s) ? `Video ${i + 1}` : `Image ${i + 1}`}
                  aria-pressed={i === active}
                  onClick={() => setActive(i)}
                  className={isVideo(s) ? "is-video" : undefined}
                >
                  {isVideo(s) ? <video src={s} muted playsInline preload="metadata" /> : <img src={s} alt="" {...responsive(s, "90px")} />}
                </button>
              ))}
            </div>
          )}
          <div className="pd-stage-wrap">
            <div
              ref={stage}
              className={"pd-stage" + (showroom ? " showroom-mode" : "")}
              onPointerMove={magnify}
              onClick={() => !showroom && setLightbox(active)}
              role={showroom ? undefined : "button"}
              tabIndex={showroom ? -1 : 0}
              aria-label={showroom ? undefined : "Open full-screen gallery"}
              onKeyDown={(e) => !showroom && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setLightbox(active))}
            >
              <div className="pd-frame">
                <Media key={src} src={src} alt={p.name} className="pd-img" lazy={false} />
              </div>
              <span className="pd-spot" aria-hidden="true" />
              <span className="pd-tags">
                {p.stock === 0 ? <span className="tag">Sold out</span> : off > 0 ? <span className="tag gold">−{off}%</span> : null}
                {p.isDemo && <span className="tag ghost">Demo</span>}
              </span>
            </div>
            <div className="pd-stage-tools">
              <div className="seg" role="group" aria-label="Presentation">
                <button aria-pressed={!showroom} onClick={() => setShowroom(false)}>
                  Studio
                </button>
                <button aria-pressed={showroom} onClick={() => setShowroom(true)}>
                  <Icon name="sparkle" size={14} /> Showroom
                </button>
              </div>
              <span className="pd-hint">
                {showroom ? "Move your cursor to turn the piece in the light" : "Hover to magnify · click for full screen"}
              </span>
              {images.length > 1 && (
                <span className="pd-index">
                  {String(active + 1).padStart(2, "0")} / {String(images.length).padStart(2, "0")}
                </span>
              )}
            </div>
            {p.isDemo && <p className="caption">Stock photography (Unsplash), not the actual item.</p>}
          </div>
        </div>

        {/* ---------- Info ---------- */}
        <div className="pd-info">
          <nav className="crumbs" aria-label="Breadcrumb">
            <a href="#/">Home</a>
            <span>/</span>
            <a href="#/shop">Shop</a>
            <span>/</span>
            <a href={shopHref(p.category)}>{p.category}</a>
          </nav>
          <h1>{p.name}</h1>
          <div className="pd-price">
            <Price p={p} large />
            {off > 0 && <span className="pd-save">You save {money(p.price - unit)}</span>}
          </div>
          <p className="pd-lede">{p.description}</p>
          {p.isDemo && (
            <p className="pd-demo">
              <Icon name="sparkle" size={14} /> Demonstration listing: price, specifications and stock need owner
              verification.
            </p>
          )}
          <div className="pd-meta">
            <span className={"stock " + (p.stock ? "" : "out")}>
              <i aria-hidden="true" />
              {p.stock === 0 ? "Currently sold out" : p.stock <= 5 ? `Only ${p.stock} left` : "In stock, ready to ship"}
            </span>
            <span className="pd-sku">SKU {p.sku}</span>
          </div>
          <div className="pd-buy" ref={cta}>
            <Stepper value={q} max={Math.max(1, max)} onChange={setQ} label={p.name} />
            <button className="btn primary grow" disabled={!p.stock} onClick={() => add(p, q)}>
              Add to bag · {money(unit * q)}
            </button>
            <HeartButton p={p} className="boxed" />
          </div>
          <div className="pd-secondary">
            <button className="btn ghost grow" disabled={!p.stock} onClick={() => buy(p, q)}>
              Buy now
            </button>
            <button className="btn ghost grow" onClick={() => whatsapp(p, q)}>
              <Icon name="chat" size={17} /> WhatsApp enquiry
            </button>
          </div>
          <ul className="pd-assure">
            <li>
              <Icon name="truck" size={22} />
              <span>
                <b>Delivery</b>
                {settings.shippingFee > 0
                  ? `${money(settings.shippingFee)} · free from ${money(settings.freeShippingThreshold)}`
                  : "Free shipping"}
              </span>
            </li>
            <li>
              <Icon name="shield" size={22} />
              <span>
                <b>Secure ordering</b>
                Confirmed by the store
              </span>
            </li>
            <li>
              <Icon name="chat" size={22} />
              <span>
                <b>Personal help</b>
                Ask before you buy
              </span>
            </li>
          </ul>
          <div className="accordion">
            <details>
              <summary>
                Care <Icon name="plus" size={16} />
              </summary>
              <p>{p.care || "Care instructions are awaiting verification."}</p>
            </details>
            <details>
              <summary>
                Shipping & returns <Icon name="plus" size={16} />
              </summary>
              <p>
                Read our <a href="#/policy/shipping">shipping information</a> and{" "}
                <a href="#/policy/returns">returns policy</a>.
              </p>
            </details>
          </div>
        </div>
      </div>

      {/* ---------- The details ---------- */}
      <section className="pd-details">
        <div className="pd-details-media reveal">
          <img src={detailImage} alt="" loading="lazy" data-speed="0.07" {...responsive(detailImage, "(max-width: 760px) 100vw, 50vw")} />
        </div>
        <div className="pd-details-copy reveal" style={cssVar("--i", 1)}>
          <p className="eyebrow">The details</p>
          <h2>
            Made to be <em>noticed</em>
          </h2>
          <dl>
            <div>
              <dt>Collection</dt>
              <dd>
                <a href={shopHref(p.category)}>{p.category}</a>
              </dd>
            </div>
            <div>
              <dt>Material</dt>
              <dd>{p.material || "Awaiting verification"}</dd>
            </div>
            <div>
              <dt>Dimensions</dt>
              <dd>{p.dimensions || "Awaiting verification"}</dd>
            </div>
            <div>
              <dt>Reference</dt>
              <dd>{p.sku}</dd>
            </div>
          </dl>
        </div>
      </section>

      <Related p={p} />
      <Recent currentId={p.id} />

      {/* Slim buy bar: under the header on desktop, at the bottom on phones */}
      <div className={"pd-mini" + (miniBar ? " show" : "")} aria-hidden={!miniBar} inert={!miniBar}>
        <img src={p.image} alt="" {...responsive(p.image, "60px")} />
        <span className="pd-mini-name">
          <b>{p.name}</b>
          <Price p={p} />
        </span>
        <button className="btn primary" disabled={!p.stock} onClick={() => add(p, q)}>
          Add to bag
        </button>
      </div>

      {lightbox !== null && (
        <Lightbox images={images} start={lightbox} name={p.name} onClose={() => setLightbox(null)} />
      )}
    </div>
  );
}

function Lightbox({ images, start, name, onClose }: { images: string[]; start: number; name: string; onClose: () => void }) {
  const [i, setI] = useState(start);
  const [zoom, setZoom] = useState(false);
  const step = (d: number) => {
    setZoom(false);
    setI((n) => (n + d + images.length) % images.length);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });
  return (
    <Dialog label={`${name}: image ${i + 1} of ${images.length}`} onClose={onClose} className="lightbox">
      <div
        className={"lb-stage" + (zoom ? " zoomed" : "")}
        onClick={() => setZoom(!zoom)}
        onPointerMove={(e) => {
          if (!zoom) return;
          const r = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty("--mx", ((e.clientX - r.left) / r.width) * 100 + "%");
          e.currentTarget.style.setProperty("--my", ((e.clientY - r.top) / r.height) * 100 + "%");
        }}
      >
        <Media key={images[i]} src={images[i]} alt={`${name}, ${isVideo(images[i]) ? "video" : "image"} ${i + 1}`} lazy={false} />
      </div>
      {images.length > 1 && (
        <>
          <button className="lb-nav prev" aria-label="Previous image" onClick={() => step(-1)}>
            <Icon name="arrowLeft" />
          </button>
          <button className="lb-nav next" aria-label="Next image" onClick={() => step(1)}>
            <Icon name="arrow" />
          </button>
        </>
      )}
      <p className="lb-caption">
        {name} · {i + 1} / {images.length} · {zoom ? "Click to zoom out" : "Click to zoom in"}
      </p>
    </Dialog>
  );
}

function Related({ p }: { p: Product }) {
  const [items, setItems] = useState<Product[] | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const section = useRef<HTMLElement>(null);
  // Cards arrive after the page's reveal observer started, so observe them here.
  useReveal(section, [items]);
  useEffect(() => {
    let live = true;
    (async () => {
      const same = (await api<{ items: Product[] }>("/products?" + new URLSearchParams({ category: p.category, pageSize: "12" }))).items;
      const more = (await api<{ items: Product[] }>("/products?sort=featured&pageSize=12")).items;
      const seen = new Set([p.id]);
      const list = [...same, ...more].filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, 8);
      if (live) setItems(list);
    })().catch(() => live && setItems([]));
    return () => {
      live = false;
    };
  }, [p.id, p.category]);
  if (!items?.length) return null;
  const scroll = (d: number) => track.current?.scrollBy({ left: d * track.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <section className="pd-row" ref={section}>
      <div className="pd-row-head reveal">
        <div>
          <p className="eyebrow">Complete the look</p>
          <h2>
            Pieces that <em>pair beautifully</em>
          </h2>
        </div>
        <div className="pd-arrows">
          <button className="round-btn" aria-label="Scroll back" onClick={() => scroll(-1)}>
            <Icon name="arrowLeft" size={18} />
          </button>
          <button className="round-btn" aria-label="Scroll forward" onClick={() => scroll(1)}>
            <Icon name="arrow" size={18} />
          </button>
        </div>
      </div>
      <div className="carousel" ref={track}>
        {items.map((x, i) => (
          <ShopCard key={x.id} p={x} index={i} />
        ))}
      </div>
    </section>
  );
}

function Recent({ currentId }: { currentId: number }) {
  const list = useRecentlyViewed().filter((x) => x.id !== currentId).slice(0, 6);
  if (!list.length) return null;
  return (
    <section className="pd-recent">
      <p className="eyebrow">Recently viewed</p>
      <div className="recent-row">
        {list.map((x) => (
          <a key={x.id} href={"#/product/" + x.id} className="recent">
            <img src={x.image} alt="" loading="lazy" {...responsive(x.image, "160px")} />
            <span>
              <b>{x.name}</b>
              <Price p={x} />
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
