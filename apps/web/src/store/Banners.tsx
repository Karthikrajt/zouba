import React, { useEffect, useRef, useState } from "react";
import { type Product, api } from "../lib";
import { assetOf, mediaOf, textOf } from "../AdminConfiguration";
import { useStore } from "./context";
import { Hero3D } from "./Hero3D";
import { reducedMotion } from "./motion";
import { Icon, Media, Price, cssVar, percentOff, responsive, shopHref } from "./ui";

const OFFERS_HREF = "#/shop?offers=1&sort=discount";
const SLIDE_MS = 7000;

/**
 * The Pick of the week: the piece chosen in Settings → Homepage, or else a different
 * in-stock featured piece each week (changing on Mondays). Null until settings have loaded.
 */
export function usePickOfWeek(featured: Product[] | null) {
  const { settings, content } = useStore();
  const ready = settings.contentJson !== undefined;
  const id = /^\d+$/.test(content.pickOfWeek || "") ? content.pickOfWeek : "";
  const [chosen, setChosen] = useState<Product | null>(null);
  const [failed, setFailed] = useState("");
  useEffect(() => {
    if (!id) return setChosen(null);
    let live = true;
    api<Product>("/products/" + id)
      .then((p) => live && setChosen(p))
      // Switched off since it was chosen: fall back to the automatic pick.
      .catch(() => live && setFailed(id));
    return () => {
      live = false;
    };
  }, [id]);
  if (!ready || !featured) return null;
  if (id && failed !== id) return chosen;
  const pool = featured.filter((p) => p.stock > 0);
  // 1 January 1970 was a Thursday, so +3 days makes each week start on Monday.
  const week = Math.floor((Math.floor(Date.now() / 864e5) + 3) / 7);
  return pool.length ? pool[week % pool.length] : null;
}

/** In-stock pieces with a sale price, biggest discount first. */
function useOffers() {
  const [offers, setOffers] = useState<{ items: Product[]; total: number }>({ items: [], total: 0 });
  useEffect(() => {
    let live = true;
    api<{ items: Product[]; total: number }>("/products?offers=1&sort=discount&pageSize=12")
      .then((d) => live && setOffers({ items: d.items.filter((p) => p.stock > 0 && percentOff(p) > 0), total: d.total }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return offers;
}

/** The homepage banner: the ZOUBA hero, the Offer zone and the Pick of the week. */
export function Banners({ pick }: { pick: Product | null }) {
  const offers = useOffers();
  const [current, setCurrent] = useState("hero");
  const [playing, setPlaying] = useState(() => !reducedMotion());
  const [held, setHeld] = useState(false);
  const root = useRef<HTMLElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);

  const slides: [id: string, label: string, view: (active: boolean) => React.ReactNode][] = [
    ["hero", "ZOUBA", (active) => <HeroSlide active={active} />],
  ];
  if (offers.items.length)
    slides.push(["offers", "Offer zone", () => <OfferSlide items={offers.items} total={offers.total} />]);
  if (pick) slides.push(["pick", "Pick of the week", () => <PickSlide p={pick} />]);
  const index = Math.max(0, slides.findIndex(([id]) => id === current));
  const count = slides.length;
  const next = slides[(index + 1) % count][0];

  useEffect(() => {
    if (!playing || held || count < 2) return;
    const t = setInterval(() => {
      // Wait while the banner is scrolled away or the tab is in the background.
      const r = root.current?.getBoundingClientRect();
      if (!document.hidden && r && r.bottom > innerHeight * 0.4) setCurrent(next);
    }, SLIDE_MS);
    return () => clearInterval(t);
  }, [playing, held, count, next]);

  const show = (i: number) => {
    setPlaying(false);
    setCurrent(slides[(i + count) % count][0]);
  };
  return (
    <section
      className="banners"
      ref={root}
      aria-roledescription="carousel"
      aria-label="Highlights"
      onPointerEnter={(e) => e.pointerType === "mouse" && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={(e) => e.target.matches(":focus-visible") && setHeld(true)}
      onBlur={() => setHeld(false)}
      onTouchStart={(e) => {
        // Dragging the jhumka turns it, so swipes there don't change the banner.
        const t = e.touches[0];
        touch.current = (e.target as Element).tagName === "CANVAS" ? null : { x: t.clientX, y: t.clientY };
      }}
      onTouchEnd={(e) => {
        const from = touch.current;
        touch.current = null;
        if (!from || count < 2) return;
        const dx = e.changedTouches[0].clientX - from.x;
        const dy = e.changedTouches[0].clientY - from.y;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) show(index + (dx < 0 ? 1 : -1));
      }}
    >
      <div className="banner-slides">
        {slides.map(([id, label, view], i) => (
          <div
            key={id}
            className={"banner-slide" + (i === index ? " on" : "")}
            role="group"
            aria-roledescription="slide"
            aria-label={label}
            inert={i !== index}
          >
            {view(i === index)}
          </div>
        ))}
      </div>
      {count > 1 && (
        <div className="banner-tabs">
          {slides.map(([id, label], i) => (
            <button key={id} aria-current={i === index ? "true" : undefined} onClick={() => show(i)}>
              {label}
            </button>
          ))}
          <button
            className="banner-play"
            aria-label={playing ? "Pause banners" : "Play banners"}
            onClick={() => setPlaying(!playing)}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
              <path d={playing ? "M3 2h3v10H3zM8 2h3v10H8z" : "M3 1.5l9 5.5-9 5.5z"} />
            </svg>
          </button>
        </div>
      )}
    </section>
  );
}

function HeroSlide({ active }: { active: boolean }) {
  const { content } = useStore();
  const words = textOf(content.heroTitle, "Jewellery for Every You").trim().split(/\s+/);
  // The model portrait may be a photo, GIF or video; the 3D fallback must be a still photo.
  const portrait = mediaOf(content.heroImage, "/assets/hero.webp");
  return (
    <div className="hero">
      <div className="hero-glow" aria-hidden="true" />
      <p className="hero-wordmark" aria-hidden="true" data-speed="-0.15">
        {"ZOUBA".split("").map((c, i) => (
          <span key={i} style={cssVar("--i", i)}>
            {c}
          </span>
        ))}
      </p>
      <Hero3D fallback={assetOf(content.heroImage, "/assets/hero.webp")} active={active} />
      <div className="hero-copy">
        <p className="eyebrow rise" style={cssVar("--d", "0.5s")}>
          Jewellery & Accessories · India
        </p>
        <h1 className="hero-title">
          {words.map((w, i) => (
            <React.Fragment key={i}>
              <span className="word">
                <span style={cssVar("--i", i)}>
                  {i === words.length - 1 && words.length > 1 ? <em>{w}</em> : w}
                </span>
              </span>
              {i < words.length - 1 && " "}
            </React.Fragment>
          ))}
        </h1>
        <p className="hero-lead rise" style={cssVar("--d", "0.95s")}>
          {textOf(
            content.heroDescription,
            "A little festive. A little everyday. Find the pieces that feel like you.",
          )}
        </p>
        <div className="hero-cta rise" style={cssVar("--d", "1.1s")}>
          <a className="btn primary" href="#/shop">
            {textOf(content.heroButton, "Explore Collection")} <Icon name="arrow" size={18} />
          </a>
          <a className="btn ghost" href="#/policy/about">
            Discover ZOUBA
          </a>
        </div>
      </div>
      <a className="hero-portrait rise" style={cssVar("--d", "1.25s")} href={shopHref("Bridal jewellery")}>
        <Media src={portrait} lazy={false} priority sizes="(max-width: 760px) 60vw, 30vw" />
        <span>
          <small>The Bridal Edit</small>
          Explore <Icon name="arrow" size={14} />
        </span>
      </a>
      <p className="hero-hint rise" style={cssVar("--d", "1.4s")}>
        <span /> Drag the jhumka · Scroll to explore
      </p>
    </div>
  );
}

function OfferSlide({ items, total }: { items: Product[]; total: number }) {
  const { content } = useStore();
  return (
    <div className="promo offer">
      <div className="promo-copy">
        <p className="eyebrow light">Offer zone</p>
        <h2>
          {textOf(content.offerTitle, "") || (
            <>
              Up to <em>{percentOff(items[0])}% off</em>
            </>
          )}
        </h2>
        <p>
          {textOf(
            content.offerText,
            `${total} ${total === 1 ? "piece" : "pieces"} at a special price, while stocks last.`,
          )}
        </p>
        <a className="btn gold" href={OFFERS_HREF}>
          Shop the offers <Icon name="arrow" size={18} />
        </a>
      </div>
      <div className="offer-cards">
        {items.slice(0, 3).map((p) => (
          <a key={p.id} href={"#/product/" + p.id}>
            <span className="offer-photo">
              <img src={p.image} alt="" decoding="async" {...responsive(p.image, "(max-width: 760px) 30vw, 18vw")} />
              <span className="tag gold">−{percentOff(p)}%</span>
            </span>
            <b>{p.name}</b>
            <Price p={p} />
          </a>
        ))}
      </div>
    </div>
  );
}

function PickSlide({ p }: { p: Product }) {
  return (
    <div className="promo pick">
      <div className="promo-copy">
        <p className="eyebrow">Pick of the week</p>
        <h2>{p.name}</h2>
        <p>A little extra attention for a piece worth admiring.</p>
        <Price p={p} large />
        <a className="btn primary" href={"#/product/" + p.id}>
          See this piece <Icon name="arrow" size={18} />
        </a>
      </div>
      <a className="pick-photo" href={"#/product/" + p.id} tabIndex={-1} aria-hidden="true">
        <img src={p.image} alt="" decoding="async" {...responsive(p.image, "(max-width: 760px) 90vw, 45vw")} />
      </a>
    </div>
  );
}
