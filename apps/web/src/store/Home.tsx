import React, { useEffect, useRef, useState } from "react";
import { type Product, api } from "../lib";
import { assetOf, mediaOf, textOf } from "../AdminConfiguration";
import { useStore } from "./context";
import { Hero3D } from "./Hero3D";
import { useParallax, useReveal, useScrollProgress, useTilt } from "./motion";
import {
  HeartButton,
  Icon,
  Media,
  Price,
  ProductCard,
  SectionHead,
  SkeletonGrid,
  collections,
  cssVar,
  galleryOf,
  responsive,
  shopHref,
  useCollections,
} from "./ui";

export function Home() {
  const { content } = useStore();
  const root = useRef<HTMLDivElement>(null);
  const [featured, setFeatured] = useState<Product[] | null>(null);
  useEffect(() => {
    api<{ items: Product[] }>("/products?sort=featured&pageSize=8")
      .then((d) => setFeatured(d.items))
      .catch(() => setFeatured([]));
  }, []);
  useReveal(root, [featured]);
  useParallax(root);
  const title = textOf(content.heroTitle, "Jewellery for Every You").trim();
  const words = title.split(/\s+/);
  const showpiece = featured?.find((p) => galleryOf(p).length > 1) || featured?.[0];
  const tiles = useCollections();
  // The model portrait may be a photo, GIF or video; the 3D fallback must be a still photo.
  const portrait = mediaOf(content.heroImage, "/assets/hero.webp");
  return (
    <div className="home" ref={root}>
      {/* ---------- Hero ---------- */}
      <section className="hero">
        <div className="hero-glow" aria-hidden="true" />
        <p className="hero-wordmark" aria-hidden="true" data-speed="-0.15">
          {"ZOUBA".split("").map((c, i) => (
            <span key={i} style={cssVar("--i", i)}>
              {c}
            </span>
          ))}
        </p>
        <Hero3D fallback={assetOf(content.heroImage, "/assets/hero.webp")} />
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
      </section>

      <div className="marquee" aria-hidden="true">
        <div className="marquee-track">
          {[0, 1].map((copy) =>
            collections.map((c) => (
              <span key={copy + c.name}>
                {c.name} <i>✦</i>
              </span>
            )),
          )}
        </div>
      </div>

      {/* ---------- Featured collections ---------- */}
      <section className="block">
        <SectionHead eyebrow="Featured collections" title={<>Chosen for <em>every chapter</em></>}>
          <a className="link-arrow" href="#/collections">
            All collections <Icon name="arrow" size={16} />
          </a>
        </SectionHead>
        <div className="editorial-grid">
          {tiles.map((c, i) => (
            <CollectionTile key={c.name} c={c} index={i} />
          ))}
        </div>
      </section>

      {/* ---------- Best sellers ---------- */}
      <section className="block soft">
        <SectionHead eyebrow="Best sellers" title={<>The pieces <em>everyone asks about</em></>}>
          <a className="link-arrow" href="#/shop">
            Shop all <Icon name="arrow" size={16} />
          </a>
        </SectionHead>
        {featured === null ? (
          <SkeletonGrid />
        ) : featured.length ? (
          <div className="pgrid">
            {featured.slice(0, 4).map((p, i) => (
              <ProductCard key={p.id} p={p} index={i} />
            ))}
          </div>
        ) : (
          <p className="muted center">The collection is being prepared. Please check back soon.</p>
        )}
      </section>

      {/* ---------- Brand story ---------- */}
      <BrandStory />

      {/* ---------- Featured product ---------- */}
      {showpiece && <Showroom p={showpiece} />}

      {/* ---------- Promise ---------- */}
      <section className="block">
        <div className="promise">
          {[
            ["sparkle", "Chosen with care", "Every listing shows its price, SKU and stock before you decide."],
            ["truck", "Delivered across India", "Shipping costs are shown in your bag before checkout."],
            ["chat", "A personal touch", "Enquire on WhatsApp and talk to the store directly."],
            ["shield", "Secure checkout", "Orders are verified by the store; online payments run through Razorpay."],
          ].map(([icon, t, b], i) => (
            <div key={t} className="reveal" style={cssVar("--i", i)}>
              <Icon name={icon} size={26} />
              <h3>{t}</h3>
              <p>{b}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- Testimonials ---------- */}
      <Testimonials />

      {/* ---------- Social gallery ---------- */}
      <SocialGallery />
    </div>
  );
}

function CollectionTile({ c, index }: { c: (typeof collections)[number]; index: number }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useTilt(ref, 4);
  return (
    <a ref={ref} className={"tile reveal t" + index} style={cssVar("--i", index % 3)} href={shopHref(c.name)}>
      <span className="tile-media">
        <Media src={c.image} sizes="(max-width: 760px) 100vw, 40vw" />
      </span>
      <span className="tile-glare" aria-hidden="true" />
      <span className="tile-copy">
        <small>0{index + 1}</small>
        <strong>{c.name}</strong>
        <span className="tile-blurb">{c.blurb}</span>
        <span className="tile-cta">
          Explore collection <Icon name="arrow" size={16} />
        </span>
      </span>
    </a>
  );
}

function BrandStory() {
  const { content } = useStore();
  const ref = useRef<HTMLElement>(null);
  useScrollProgress(ref);
  const title = textOf(content.storyTitle, "Made part of your story.");
  const body = textOf(
    content.storyBody,
    "From the everyday to the eagerly awaited. Discover the ZOUBA collection, one detail at a time.",
  );
  return (
    <section className="story" ref={ref}>
      <div className="story-sticky">
        <div className="story-media">
          <Media
            src={mediaOf(content.storyImage, "/assets/editorial.webp")}
            alt={content.storyImage ? "" : "Bride wearing a gold nath and maang tikka"}
          />
        </div>
        <div className="story-veil" aria-hidden="true" />
        <div className="story-copy">
          <p className="eyebrow light">The ZOUBA story</p>
          <h2>{title}</h2>
          <p className="story-line l1">{body}</p>
          <p className="story-line l2">
            Jewellery for festive mornings, quiet evenings and every celebration between.
          </p>
          <a className="btn light story-line l3" href="#/policy/about">
            Discover ZOUBA <Icon name="arrow" size={18} />
          </a>
        </div>
      </div>
    </section>
  );
}

function Showroom({ p }: { p: Product }) {
  const { add } = useStore();
  const stage = useRef<HTMLDivElement>(null);
  useTilt(stage, 10);
  const images = galleryOf(p);
  const [img, setImg] = useState(images[0]);
  return (
    <section className="showroom">
      <div className="showroom-inner">
        <div className="showroom-stage reveal" ref={stage}>
          <span className="orbit o1" aria-hidden="true" />
          <span className="orbit o2" aria-hidden="true" />
          <div className="showroom-frame">
            <img key={img} src={img} alt={p.name} {...responsive(img, "(max-width: 760px) 90vw, 45vw")} />
            <span className="showroom-glare" aria-hidden="true" />
          </div>
          {images.length > 1 && (
            <div className="showroom-thumbs">
              {images.map((src, i) => (
                <button
                  key={src}
                  aria-label={`View image ${i + 1} of ${p.name}`}
                  aria-pressed={img === src}
                  onClick={() => setImg(src)}
                >
                  <img src={src} alt="" loading="lazy" {...responsive(src, "90px")} />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="showroom-copy reveal" style={cssVar("--i", 1)}>
          <p className="eyebrow light">Featured piece</p>
          <h2>{p.name}</h2>
          <Price p={p} large />
          <p>{p.description}</p>
          <dl>
            <div>
              <dt>Collection</dt>
              <dd>{p.category}</dd>
            </div>
            <div>
              <dt>Material</dt>
              <dd>{p.material || "Details on request"}</dd>
            </div>
            <div>
              <dt>Availability</dt>
              <dd>{p.stock ? (p.stock <= 5 ? `Only ${p.stock} left` : "In stock") : "Sold out"}</dd>
            </div>
          </dl>
          <div className="buy-row">
            <a className="btn gold" href={"#/product/" + p.id}>
              Explore product <Icon name="arrow" size={18} />
            </a>
            <button className="btn light-ghost" disabled={!p.stock} onClick={() => add(p)}>
              Add to bag
            </button>
            <HeartButton p={p} className="boxed light" />
          </div>
          <p className="hint">Move your cursor over the piece to see it catch the light.</p>
        </div>
      </div>
    </section>
  );
}

/* Placeholder copy: replace with verified customer reviews before launch. */
const testimonials = [
  ["The jhumkas looked even better in person, and the packaging felt like a gift.", "Sample review", "Chennai"],
  ["Ordering on WhatsApp was so easy. They helped me match a set for my sister's wedding.", "Sample review", "Bengaluru"],
  ["Light enough to wear all evening, and every photo came out beautifully.", "Sample review", "Kochi"],
];
function Testimonials() {
  const [i, setI] = useState(0);
  return (
    <section className="block soft testimonials">
      <SectionHead eyebrow="Kind words" title={<>Worn, loved <em>and remembered</em></>} align="center" />
      <figure className="quote reveal" aria-live="polite">
        <span className="quote-mark" aria-hidden="true">“</span>
        <blockquote key={i}>{testimonials[i][0]}</blockquote>
        <figcaption>
          {testimonials[i][1]} · {testimonials[i][2]}
        </figcaption>
      </figure>
      <div className="quote-dots" role="group" aria-label="Choose a testimonial">
        {testimonials.map((_, n) => (
          <button key={n} aria-label={`Testimonial ${n + 1}`} aria-pressed={n === i} onClick={() => setI(n)} />
        ))}
      </div>
      <p className="placeholder-note">
        Sample testimonials shown for layout. Replace with verified customer reviews before launch.
      </p>
    </section>
  );
}

function SocialGallery() {
  const { content } = useStore();
  const insta =
    typeof content.instagram === "string" &&
    /^https:\/\/([a-z0-9-]+\.)?instagram\.com\//i.test(content.instagram)
      ? content.instagram
      : "";
  const shots = [
    "/assets/editorial.webp",
    "/assets/product-7.webp",
    "/assets/detail-1.webp",
    "/assets/product-5.webp",
    "/assets/product-10.webp",
    "/assets/detail-2.webp",
  ];
  return (
    <section className="block social">
      <SectionHead eyebrow="Seen on you" title={<>Follow the <em>sparkle</em></>} align="center">
        {insta ? (
          <a className="link-arrow" href={insta} target="_blank" rel="noreferrer">
            <Icon name="instagram" size={18} /> Follow ZOUBA on Instagram
          </a>
        ) : (
          <p className="muted">Styling moments from the ZOUBA collection.</p>
        )}
      </SectionHead>
      <div className="social-grid">
        {shots.map((src, i) => (
          <a
            key={src}
            href={insta || "#/shop"}
            {...(insta ? { target: "_blank", rel: "noreferrer" } : {})}
            className="social-tile reveal"
            style={cssVar("--i", i % 3)}
            aria-label={insta ? "Open ZOUBA on Instagram" : "Shop the collection"}
          >
            <img src={src} alt="" loading="lazy" decoding="async" {...responsive(src, "(max-width: 760px) 50vw, 17vw")} />
            <span>
              <Icon name={insta ? "instagram" : "bag"} size={22} />
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
