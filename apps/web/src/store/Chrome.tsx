import { useEffect, useRef, useState } from "react";
import type { User } from "../lib";
import { assetOf, textOf } from "../AdminConfiguration";
import { useStore, useWishlist } from "./context";
import { Icon, cssVar, shopHref, useCollections } from "./ui";
import { reducedMotion } from "./motion";
import { measurementTools, setAdsConsent, useAdsConsent } from "./meta";

export const navLinks: [label: string, href: string, active: (r: string) => boolean][] = [
  ["Home", "#/", (r) => r === "/"],
  ["Shop", "#/shop", (r) => r.startsWith("/shop") || r.startsWith("/product/")],
  ["Collections", "#/collections", (r) => r === "/collections"],
  ["About Us", "#/policy/about", (r) => r === "/policy/about"],
  ["Contact", "#/policy/contact", (r) => r === "/policy/contact"],
];

export function Header({
  route,
  user,
  count,
}: {
  route: string;
  user: User | null;
  count: number;
}) {
  const { content, openSearch } = useStore();
  const saved = useWishlist().length;
  const menuCollections = useCollections();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const overHero = route === "/" && !scrolled;
  useEffect(() => {
    const onScroll = () => setScrolled(scrollY > 40);
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => setOpen(false), [route]);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      removeEventListener("keydown", onKey);
    };
  }, [open]);
  const logo = assetOf(content.logo, "/assets/logo.svg");
  return (
    <>
      <header className={"site-header" + (overHero ? " over-hero" : " solid")}>
        <div className="announce">
          {textOf(content.announcement, "Jewellery for every you · Crafted for India · Prices in INR")}
        </div>
        <div className="bar">
          <button
            className="icon-btn menu-btn"
            aria-label="Open menu"
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen(true)}
          >
            <Icon name="menu" />
          </button>
          <a href="#/" className="brand" aria-label="ZOUBA home">
            <img src={logo} alt="ZOUBA Jewellery & Accessories" />
          </a>
          <nav className="main-nav" aria-label="Main navigation">
            {navLinks.map(([label, href, active]) => (
              <a key={href} href={href} aria-current={active(route) ? "page" : undefined}>
                {label}
              </a>
            ))}
          </nav>
          <div className="tools">
            <button className="icon-btn" aria-label="Search" onClick={openSearch}>
              <Icon name="search" />
            </button>
            <a className="icon-btn hide-sm" href="#/wishlist" aria-label={`Wishlist, ${saved} saved`}>
              <Icon name="heart" />
              {saved > 0 && <b className="count">{saved}</b>}
            </a>
            <a
              className="icon-btn hide-sm"
              href="#/account"
              aria-label={user ? `Your account, ${user.name}` : "Sign in"}
            >
              <Icon name="user" />
            </a>
            <a className="icon-btn" href="#/cart" aria-label={`Shopping bag, ${count} items`}>
              <Icon name="bag" />
              {count > 0 && (
                <b className="count" key={count}>
                  {count}
                </b>
              )}
            </a>
          </div>
        </div>
      </header>
      <div
        id="mobile-menu"
        className={"menu" + (open ? " open" : "")}
        aria-hidden={!open}
        inert={!open}
      >
        <div className="menu-panel" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="menu-top">
            <img src={logo} alt="" className="menu-logo" />
            <button ref={closeRef} className="icon-btn" aria-label="Close menu" onClick={() => setOpen(false)}>
              <Icon name="close" />
            </button>
          </div>
          <nav className="menu-links" aria-label="Mobile navigation">
            {navLinks.map(([label, href, active], i) => (
              <a key={href} href={href} style={cssVar("--i", i)} aria-current={active(route) ? "page" : undefined}>
                <span>0{i + 1}</span>
                {label}
              </a>
            ))}
          </nav>
          <p className="eyebrow">Collections</p>
          <div className="chip-row">
            {menuCollections.map((c) => (
              <a key={c.name} className="chip" href={shopHref(c.name)}>
                {c.name}
              </a>
            ))}
          </div>
          <div className="menu-foot">
            <a href="#/account">
              <Icon name="user" /> {user ? user.name : "Sign in"}
            </a>
            <a href="#/wishlist">
              <Icon name="heart" /> Wishlist ({saved})
            </a>
            <a href="#/cart">
              <Icon name="bag" /> Bag ({count})
            </a>
          </div>
        </div>
      </div>
    </>
  );
}

/** What the banner says, depending on which tools the store has set up. */
function consentText() {
  const { meta, ga } = measurementTools();
  if (meta && ga) return "We use cookies to understand how visitors use our store (Google Analytics) and to measure our ads on Facebook and Instagram.";
  if (ga) return "We use cookies to understand how visitors use our store (Google Analytics).";
  return "We use cookies to measure our ads on Facebook and Instagram.";
}

/** Asks once before any measurement (Meta Pixel, Google Analytics) starts. Hidden when neither is set up. */
export function ConsentBanner() {
  const state = useAdsConsent();
  if (state !== "ask") return null;
  return (
    <div className="consent" role="dialog" aria-label="Cookie choice">
      <p>
        {consentText()} You can shop either way.{" "}
        <a href="#/policy/privacy">Privacy policy</a>
      </p>
      <div className="consent-actions">
        <button className="btn ghost sm" onClick={() => setAdsConsent("denied")}>
          Decline
        </button>
        <button className="btn primary sm" onClick={() => setAdsConsent("granted")}>
          Accept
        </button>
      </div>
    </div>
  );
}

export function Footer() {
  const { content, settings } = useStore();
  const [note, setNote] = useState("");
  const insta =
    typeof content.instagram === "string" &&
    /^https:\/\/([a-z0-9-]+\.)?instagram\.com\//i.test(content.instagram)
      ? content.instagram
      : "";
  return (
    <footer className="site-footer">
      <section className="letter">
        <div>
          <p className="eyebrow">The ZOUBA letter</p>
          <h2>
            New pieces, quiet previews <em>and festive edits.</em>
          </h2>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            // No newsletter service is connected yet, so nothing is stored or sent.
            setNote(
              "Thank you. Newsletter sign-up isn't connected yet, so your email hasn't been saved.",
            );
            e.currentTarget.reset();
          }}
        >
          <label className="sr-only" htmlFor="letter-email">
            Email address
          </label>
          <input id="letter-email" type="email" required placeholder="Your email address" />
          <button className="btn gold">Subscribe</button>
          {note && (
            <p className="letter-note" role="status">
              {note}
            </p>
          )}
        </form>
      </section>
      <div className="foot-grid">
        <div className="foot-brand">
          <a href="#/" aria-label="ZOUBA home">
            <img src="/assets/logo-light.svg" alt="ZOUBA Jewellery & Accessories" />
          </a>
          <p>A little elegance. Entirely you.</p>
          {insta && (
            <a className="foot-social" href={insta} target="_blank" rel="noreferrer">
              <Icon name="instagram" size={18} /> Instagram
            </a>
          )}
        </div>
        <div>
          <h3>Discover</h3>
          <a href="#/shop">All jewellery</a>
          <a href="#/collections">Collections</a>
          <a href="#/shop?sort=newest">New arrivals</a>
          <a href="#/wishlist">Wishlist</a>
        </div>
        <div>
          <h3>Customer care</h3>
          <a href="#/policy/contact">Contact us</a>
          <a href="#/policy/shipping">Shipping</a>
          <a href="#/policy/returns">Returns & refunds</a>
          <a href="#/policy/care">Jewellery care</a>
          <a href="#/policy/faq">FAQs</a>
        </div>
        <div>
          <h3>ZOUBA</h3>
          <a href="#/policy/about">Our story</a>
          <a href="#/policy/privacy">Privacy policy</a>
          <a href="#/policy/terms">Terms & conditions</a>
          <a href="#/account">Your account</a>
          {settings.supportEmail && (
            <a href={"mailto:" + settings.supportEmail}>{settings.supportEmail}</a>
          )}
        </div>
      </div>
      <div className="foot-base">
        <small>
          © {new Date().getFullYear()} {textOf(content.storeName, "ZOUBA Jewellery & Accessories")} · India
        </small>
        <small>
          {import.meta.env.VITE_PREVIEW === "1"
            ? "Design preview · Demo catalogue · Sign-in and checkout are turned off"
            : "Development store · Demonstration catalogue · Test payments only"}
        </small>
        <a href="#/admin">Store administration</a>
      </div>
    </footer>
  );
}

/** Brief branded intro on the first visit of a session. */
export function Loader() {
  const [state, setState] = useState<"show" | "leave" | "gone">(() => {
    try {
      if (reducedMotion() || sessionStorage.getItem("zouba-intro")) return "gone";
    } catch {}
    return "show";
  });
  useEffect(() => {
    if (state !== "show") return;
    try {
      sessionStorage.setItem("zouba-intro", "1");
    } catch {}
    const t1 = setTimeout(() => setState("leave"), 1300);
    const t2 = setTimeout(() => setState("gone"), 2000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);
  if (state === "gone") return null;
  return (
    <div className={"loader " + state} aria-hidden="true">
      <div className="loader-mark">
        {"ZOUBA".split("").map((c, i) => (
          <span key={i} style={cssVar("--i", i)}>
            {c}
          </span>
        ))}
      </div>
      <i className="loader-line" />
    </div>
  );
}
