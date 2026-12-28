import { useRef } from "react";
import { aboutValueDefaults, mediaListOf, mediaOf, textOf } from "../AdminConfiguration";
import { useStore } from "./context";
import { useParallax, useReveal } from "./motion";
import { Icon, Media, cssVar } from "./ui";

type Policy = { title: string; body: string[] };

export function About({ policy, fallback }: { policy: Policy; fallback: Policy }) {
  const { content } = useStore();
  const root = useRef<HTMLDivElement>(null);
  useReveal(root);
  useParallax(root);
  // Admin-edited titles like "A little elegance. Entirely you." get an italic second sentence.
  const split = policy.title.match(/^(.+?[.!?])\s+(.+)$/);
  // Text, photos and "What we believe" come from Settings → About page; each blank part
  // falls back on its own to the built-in text.
  const about = content.about || {};
  const body = policy.body.length ? policy.body : fallback.body;
  const lead = textOf(about.intro, body[0] || "");
  const rest = about.note?.trim() ? about.note.split("\n").filter((l) => l.trim()) : body.slice(1);
  const values = aboutValueDefaults.map((d, i) => {
    const v = about.values?.[i];
    return { title: textOf(v?.title, d.title), body: textOf(v?.body, d.body) };
  });
  const gallery = mediaListOf(about.gallery, [
    "/assets/product-1.webp",
    "/assets/detail-2.webp",
    "/assets/product-12.webp",
    "/assets/product-6.webp",
  ]);
  return (
    <div className="about" ref={root}>
      <section className="about-hero">
        <div className="about-hero-media" data-speed="0.12">
          <Media
            src={mediaOf(about.image, "/assets/editorial.webp")}
            alt={about.image ? "" : "Bride wearing festive jewellery"}
            lazy={false}
            sizes="100vw"
          />
        </div>
        <div className="about-hero-copy">
          <p className="eyebrow light rise">Our story</p>
          <h1 className="rise" style={cssVar("--d", "0.1s")}>
            {split ? (
              <>
                {split[1]} <em>{split[2]}</em>
              </>
            ) : (
              policy.title
            )}
          </h1>
          {lead && (
            <p className="rise" style={cssVar("--d", "0.2s")}>
              {lead}
            </p>
          )}
        </div>
      </section>
      <section className="about-quote reveal">
        <span aria-hidden="true">✦</span>
        <h2>{textOf(content.storyTitle, "Made part of your story.")}</h2>
        <p>
          {textOf(
            content.storyBody,
            "From the everyday to the eagerly awaited. Discover the ZOUBA collection, one detail at a time.",
          )}
        </p>
      </section>
      <section className="about-split">
        <div className="about-split-media reveal">
          <Media
            src={mediaOf(about.splitImage, "/assets/detail-1.webp")}
            alt={about.splitImage ? "" : "Temple jhumkas with ruby stones"}
            data-speed="0.06"
            sizes="(max-width: 760px) 100vw, 45vw"
          />
        </div>
        <div className="about-values">
          <p className="eyebrow reveal">What we believe</p>
          {values.map(({ title: t, body: b }, i) => (
            <article key={i} className="reveal" style={cssVar("--i", i)}>
              <span>0{i + 1}</span>
              <div>
                <h3>{t}</h3>
                <p>{b}</p>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className="about-gallery">
        {gallery.map((src, i) => (
          <div key={src + i} className="reveal" style={cssVar("--i", i)}>
            <Media src={src} sizes="(max-width: 760px) 50vw, 25vw" />
          </div>
        ))}
      </section>
      {rest.length > 0 && (
        <section className="prose reveal">
          <p className="eyebrow">Where we are today</p>
          {rest.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </section>
      )}
      <section className="cta-band reveal">
        <h2>
          Find the piece that feels <em>like you.</em>
        </h2>
        <a className="btn gold" href="#/shop">
          Explore the collection <Icon name="arrow" size={18} />
        </a>
      </section>
    </div>
  );
}

const policyLinks: [string, string][] = [
  ["contact", "Contact us"],
  ["shipping", "Shipping"],
  ["returns", "Returns & refunds"],
  ["care", "Jewellery care"],
  ["faq", "FAQs"],
  ["privacy", "Privacy policy"],
  ["terms", "Terms & conditions"],
];

export function PolicyPage({ policyKey, policy }: { policyKey: string; policy: Policy }) {
  const { content, settings } = useStore();
  return (
    <div className="policy">
      <section className="page-hero">
        <p className="eyebrow rise">Customer care</p>
        <h1 className="rise" style={cssVar("--d", "0.08s")}>
          {policy.title}
        </h1>
      </section>
      <div className="policy-layout">
        <nav className="policy-nav" aria-label="Customer care pages">
          {policyLinks.map(([k, label]) => (
            <a key={k} href={"#/policy/" + k} aria-current={k === policyKey ? "page" : undefined}>
              {label}
            </a>
          ))}
        </nav>
        <article className="prose">
          {policy.body.map((p) => (
            <p key={p}>{p}</p>
          ))}
          {policyKey === "contact" && (
            <div className="contact-cards">
              <div>
                <small>Visit or write</small>
                <p>{textOf(content.businessAddress, "Business address awaiting store setup.")}</p>
              </div>
              <div>
                <small>Call</small>
                <p>{textOf(content.supportPhone, "Customer care phone awaiting store setup.")}</p>
              </div>
              <div>
                <small>Email</small>
                <p>
                  {settings.supportEmail ? (
                    <a href={"mailto:" + settings.supportEmail}>{settings.supportEmail}</a>
                  ) : (
                    "Support email awaiting store setup."
                  )}
                </p>
              </div>
            </div>
          )}
          {policyKey !== "contact" && settings.supportEmail && (
            <p className="muted">
              Questions? Write to <a href={"mailto:" + settings.supportEmail}>{settings.supportEmail}</a>.
            </p>
          )}
        </article>
      </div>
    </div>
  );
}
