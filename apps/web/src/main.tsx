import { createRequestId } from "./request-id";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/cormorant-garamond/300.css";
import "@fontsource/cormorant-garamond/400.css";
import "@fontsource/cormorant-garamond/500.css";
import "@fontsource/cormorant-garamond/400-italic.css";
import "@fontsource/cormorant-garamond/500-italic.css";
import "@fontsource-variable/manrope";
import "./store/store.css";
import { GoogleButton } from "./google";
import { contentOf, textOf } from "./AdminConfiguration";
import { openRazorpay, type PaymentOptions } from "./razorpay";
import {
  type Product,
  type Line,
  type User,
  type Order,
  type Settings,
  money,
  api,
  send,
  trackingUrl,
} from "./lib";
import { Admin } from "./admin/Admin";
import { type Store, StoreCtx } from "./store/context";
import { ConsentBanner, Footer, Header, Loader } from "./store/Chrome";
import { adsConsentGiven, initMeta, track } from "./store/meta";
import { Home } from "./store/Home";
import { Collections, MiniGrid, Wishlist } from "./store/Shop";
import { Shop } from "./store/Listing";
import { ProductDetail } from "./store/ProductDetail";
import { About, PolicyPage } from "./store/Pages";
import { Icon, QuickView, SearchOverlay, collections, cssVar, responsive, shopHref } from "./store/ui";
function initialCart(): Line[] {
  try {
    const v = JSON.parse(localStorage.getItem("zouba-cart") || "[]");
    return Array.isArray(v)
      ? v.filter(
          (x) =>
            x.product &&
            Number.isInteger(x.quantity) &&
            x.quantity > 0 &&
            x.quantity <= 20,
        )
      : [];
  } catch {
    return [];
  }
}
const policies: Record<string, { title: string; body: string[] }> = {
  about: {
    title: "A little elegance. Entirely you.",
    body: [
      "ZOUBA Jewellery & Accessories is an artificial jewellery brand being prepared for customers in India.",
      "Our store is in setup. The current collection contains clearly labelled demonstration products. Our story and verified product details will be added before launch.",
    ],
  },
  contact: {
    title: "Let’s talk jewellery",
    body: [
      "We would love to help you choose. Contact details will appear here after the store owner completes setup.",
      "Do not send payments to an unverified number. This development store does not collect online payments.",
    ],
  },
  shipping: {
    title: "Shipping policy",
    body: [
      "DRAFT — owner approval required before launch.",
      "Serviceable locations, dispatch times, shipping fees, delivery estimates and courier partners are pending confirmation. Checkout displays configured shipping fees before an order is submitted.",
    ],
  },
  returns: {
    title: "Returns & refunds",
    body: [
      "DRAFT — owner approval required before launch.",
      "Return eligibility, reporting windows, damaged-item evidence, cancellation terms and refund timelines are pending confirmation. Contact the store before sending any return.",
    ],
  },
  privacy: {
    title: "Privacy policy",
    body: [
      "DRAFT — owner and legal review required.",
      "The application stores account contact details, hashed passwords, order addresses and purchase records to operate the store. It uses an essential login cookie and browser cart storage. It does not store card details.",
      "The business identity, privacy contact, data retention, deletion request process, hosting providers and applicable rights must be added before launch.",
    ],
  },
  terms: {
    title: "Terms & conditions",
    body: [
      "DRAFT — owner and legal review required.",
      "Demonstration products are not verified inventory. Orders submitted through the manual workflow are unpaid requests pending store confirmation. No payment gateway is enabled.",
      "Business details, tax treatment, pricing, fulfilment, disputes and applicable consumer terms must be approved before launch.",
    ],
  },
  faq: {
    title: "Good questions, thoughtful answers",
    body: [
      "Can I pay online? Online payments are currently disabled. A manual order request never means payment has been collected.",
      "Can I enquire on WhatsApp? Yes, once the owner configures a verified number. You review and send the message yourself.",
      "Are the products shown available? These are demonstration entries. Real prices, stock and specifications require verification.",
    ],
  },
  care: {
    title: "Jewellery care guide",
    body: [
      "Product-specific care instructions are pending verification. Check the care section on your selected product and follow the supplier’s instructions.",
      "The store does not currently make claims about materials, water resistance, tarnish resistance or skin sensitivity.",
    ],
  },
};
function App() {
  const [route, setRoute] = useState(location.hash.slice(1) || "/");
  const [cart, setCart] = useState<Line[]>(initialCart);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [notice, setNotice] = useState<{ text: string; image?: string } | null>(null);
  const [quick, setQuick] = useState<Product | null>(null);
  const [searching, setSearching] = useState(false);
  const [settings, setSettings] = useState<Settings>({
    id: 1,
    whatsApp: "",
    shippingFee: 0,
    freeShippingThreshold: 999,
    acceptManualOrders: false,
    supportEmail: "",
  });
  useEffect(() => {
    const change = () => {
      setRoute(location.hash.slice(1) || "/");
      // Instant, so the page-level smooth scrolling doesn't animate route changes.
      window.scrollTo({ top: 0, behavior: "instant" });
    };
    window.addEventListener("hashchange", change);
    api<User>("/auth/me")
      .then(setUser)
      .catch(() => {})
      .finally(() => setAuthReady(true));
    api<Settings>("/settings")
      .then(setSettings)
      .catch(() => {});
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("zouba-cart", JSON.stringify(cart));
    } catch {}
  }, [cart]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    setQuick(null);
    setSearching(false);
  }, [route]);
  // Meta Pixel: a page view per storefront page (nothing is sent without the shopper's consent).
  useEffect(() => {
    if (!route.startsWith("/admin")) {
      initMeta();
      track("PageView");
    }
  }, [route]);
  const add = (p: Product, qty = 1) => {
    const current = cart.find((l) => l.product.id === p.id)?.quantity || 0;
    if (current + qty > Math.min(p.stock, 20)) {
      setNotice({ text: "That's more than we have in stock (or the 20-piece limit)." });
      return;
    }
    setCart((prev) =>
      current
        ? prev.map((l) => (l.product.id === p.id ? { product: p, quantity: current + qty } : l))
        : [...prev, { product: p, quantity: qty }],
    );
    setNotice({ text: `${p.name} is in your bag.`, image: p.image });
    track("AddToCart", {
      value: (p.salePrice ?? p.price) * qty,
      content_ids: [p.sku],
      content_type: "product",
      num_items: qty,
    });
  };
  const count = cart.reduce((n, l) => n + l.quantity, 0);
  const subtotal = cart.reduce(
    (n, l) => n + (l.product.salePrice ?? l.product.price) * l.quantity,
    0,
  );
  const shipping =
    subtotal >= settings.freeShippingThreshold ? 0 : settings.shippingFee;
  const whatsapp = (p: Product, q: number) => {
    if (!settings.whatsApp) {
      setNotice({ text: "WhatsApp enquiries open once the store adds its number." });
      return;
    }
    const url = location.origin + location.pathname + "#/product/" + p.id;
    window.open(
      "https://wa.me/" +
        settings.whatsApp +
        "?text=" +
        encodeURIComponent(
          `Hello ZOUBA, I would like to enquire about ${p.name}, SKU ${p.sku}, quantity ${q}. ${url}`,
        ),
      "_blank",
      "noopener,noreferrer",
    );
  };
  const content = contentOf(settings);
  const policyKey = route.split("/")[2];
  const customPolicy = content.policies?.[policyKey];
  const shownPolicy =
    customPolicy &&
    typeof customPolicy.title === "string" &&
    customPolicy.title.trim() &&
    Array.isArray(customPolicy.body) &&
    customPolicy.body.every((p) => typeof p === "string")
      ? customPolicy
      : policies[policyKey] || policies.faq;
  const inAdmin = route.startsWith("/admin");
  useEffect(() => {
    // The admin studio sets its own title.
    if (!inAdmin)
      document.title = textOf(content.storeName, "ZOUBA Jewellery & Accessories");
    for (const [name, value, fallback] of [
      ["--wine", content.accentColor, "#710014"],
      ["--gold", content.goldColor, "#C5A46D"],
      ["--ivory", content.backgroundColor, "#FAF7F2"],
    ])
      document.documentElement.style.setProperty(
        name as string,
        typeof value === "string" && /^#[a-f0-9]{6}$/i.test(value)
          ? value
          : (fallback as string),
      );
  }, [settings.contentJson, inAdmin]);
  const go = (p: string) => {
    location.hash = p;
  };
  const store: Store = {
    add,
    buy: (p, q) => {
      add(p, q);
      go("/cart");
    },
    whatsapp,
    quickView: setQuick,
    openSearch: () => setSearching(true),
    settings,
    content,
  };
  // The admin studio is a full-screen app with its own navigation.
  if (inAdmin)
    return (
      <Admin
        route={route}
        user={user}
        authReady={authReady}
        setUser={setUser}
        settings={settings}
        setSettings={setSettings}
      />
    );
  const base = route.split("?")[0];
  let page: React.ReactNode;
  if (route === "/") page = <Home />;
  else if (route.startsWith("/shop")) page = <Shop key={route} />;
  else if (route.startsWith("/product/"))
    page = <ProductDetail id={Number(route.split("/")[2])} />;
  else if (route === "/collections") page = <Collections />;
  else if (route === "/wishlist") page = <Wishlist />;
  else if (route === "/cart")
    page = (
      <Cart cart={cart} setCart={setCart} settings={settings} subtotal={subtotal} shipping={shipping} />
    );
  else if (route === "/checkout")
    page = (
      <Checkout
        cart={cart}
        user={user}
        settings={settings}
        subtotal={subtotal}
        shipping={shipping}
        onSuccess={(o) => {
          // Same event id as the server's Purchase report, so Meta counts it once.
          track(
            "Purchase",
            {
              value: o.total,
              content_ids: o.items.map((l) => l.sku || String(l.productId)),
              content_type: "product",
              num_items: o.items.reduce((n, l) => n + l.quantity, 0),
            },
            "order-" + o.id,
          );
          setCart([]);
          try {
            sessionStorage.setItem("zouba-last-order", JSON.stringify(o));
          } catch {}
          go("/confirmation");
        }}
      />
    );
  else if (route === "/confirmation") page = <Confirmation />;
  else if (route === "/account") page = <Account user={user} setUser={setUser} />;
  else if (route === "/policy/about") page = <About policy={shownPolicy} fallback={policies.about} />;
  else if (route.startsWith("/policy/"))
    page = <PolicyPage policyKey={policyKey} policy={shownPolicy} />;
  else page = <Empty title="This page could not be found." href="#/" action="Return home" />;
  return (
    <StoreCtx.Provider value={store}>
      <Loader />
      <a
        className="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
      >
        Skip to content
      </a>
      <Header route={route} user={user} count={count} />
      <main id="main" tabIndex={-1} key={base} className={"page-enter" + (route === "/" ? " is-home" : "")}>
        {page}
      </main>
      <Footer />
      <ConsentBanner />
      {quick && <QuickView p={quick} onClose={() => setQuick(null)} />}
      {searching && <SearchOverlay onClose={() => setSearching(false)} />}
      {notice && (
        <div className="toast" role="status">
          {notice.image && <img src={notice.image} alt="" {...responsive(notice.image, "60px")} />}
          <span>{notice.text}</span>
          {notice.image && route !== "/cart" && <a href="#/cart">View bag</a>}
        </div>
      )}
    </StoreCtx.Provider>
  );
}
function Cart({
  cart,
  setCart,
  settings,
  subtotal,
  shipping,
}: {
  cart: Line[];
  setCart: React.Dispatch<React.SetStateAction<Line[]>>;
  settings: Settings;
  subtotal: number;
  shipping: number;
}) {
  const [leaving, setLeaving] = useState<number[]>([]);
  const count = cart.reduce((n, l) => n + l.quantity, 0);
  const setQty = (id: number, q: number) =>
    setCart((prev) =>
      prev.map((x) => (x.product.id === id ? { ...x, quantity: q } : x)),
    );
  const remove = (id: number) => {
    // Let the exit animation play before the line leaves the list.
    setLeaving((l) => [...l, id]);
    setTimeout(() => {
      setCart((prev) => prev.filter((x) => x.product.id !== id));
      setLeaving((l) => l.filter((x) => x !== id));
    }, 320);
  };
  const remaining = settings.freeShippingThreshold - subtotal;
  const showProgress = settings.shippingFee > 0 && settings.freeShippingThreshold > 0;
  if (!cart.length)
    return (
      <div className="cart">
        <section className="c-empty">
          <div className="c-empty-icon s-rise">
            <Icon name="bag" />
          </div>
          <h1 className="s-rise" style={cssVar("--d", "0.08s")}>
            Your bag is <em>empty.</em>
          </h1>
          <p className="s-rise" style={cssVar("--d", "0.16s")}>
            Your next favourite is waiting.
          </p>
          <a className="button s-rise" style={cssVar("--d", "0.24s")} href="#/shop">
            Explore the collection <span>→</span>
          </a>
          <div className="c-empty-cats s-rise" style={cssVar("--d", "0.32s")}>
            {collections.map((c) => (
              <a key={c.name} className="chip" href={shopHref(c.name)}>
                {c.name}
              </a>
            ))}
          </div>
        </section>
        <section className="c-more">
          <div className="section-head">
            <p className="eyebrow">Our favourites</p>
            <h2>
              Pieces you <em>might love</em>
            </h2>
          </div>
          <MiniGrid />
        </section>
      </div>
    );
  return (
    <div className="cart">
      <section className="c-head">
        <div>
          <p className="eyebrow">YOUR SELECTION</p>
          <h1>
            Your <em>bag</em>
          </h1>
        </div>
        <p className="c-count">
          {count} {count === 1 ? "item" : "items"} ·{" "}
          <a className="text-link" href="#/shop">
            Continue shopping
          </a>
        </p>
      </section>
      <div className="c-layout">
        <div>
          {showProgress && (
            <div className="c-ship">
              <p>
                {remaining > 0 ? (
                  <>
                    Add <b>{money(remaining)}</b> more for free shipping
                  </>
                ) : (
                  <>
                    <span aria-hidden="true">✦</span> You've unlocked free shipping
                  </>
                )}
              </p>
              <div className="c-bar">
                <span
                  style={{
                    width: `${Math.min(100, (subtotal / settings.freeShippingThreshold) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}
          <ul className="c-lines">
            {cart.map((l, i) => {
              const p = l.product;
              const max = Math.min(20, p.stock);
              const unit = p.salePrice ?? p.price;
              return (
                <li
                  key={p.id}
                  className={"c-line" + (leaving.includes(p.id) ? " leaving" : "")}
                  style={cssVar("--i", i)}
                >
                  <a className="c-img" href={"#/product/" + p.id}>
                    <img src={p.image} alt={p.name} {...responsive(p.image, "160px")} />
                  </a>
                  <div className="c-info">
                    <small>{p.category}</small>
                    <h3>
                      <a href={"#/product/" + p.id}>{p.name}</a>
                    </h3>
                    <p>
                      {money(unit)}
                      {p.salePrice && <del>{money(p.price)}</del>}
                      <span className="c-sku">{p.sku}</span>
                    </p>
                    <div className="c-actions">
                      <div className="c-qty" role="group" aria-label={`Quantity for ${p.name}`}>
                        <button
                          aria-label="Decrease quantity"
                          disabled={l.quantity <= 1}
                          onClick={() => setQty(p.id, l.quantity - 1)}
                        >
                          −
                        </button>
                        <output aria-live="polite">{l.quantity}</output>
                        <button
                          aria-label="Increase quantity"
                          disabled={l.quantity >= max}
                          onClick={() => setQty(p.id, l.quantity + 1)}
                        >
                          +
                        </button>
                      </div>
                      <button className="c-remove" onClick={() => remove(p.id)}>
                        Remove
                      </button>
                    </div>
                    {l.quantity >= max && (
                      <small className="c-limit">
                        {max === 20 ? "Maximum 20 per order" : `Only ${max} available`}
                      </small>
                    )}
                  </div>
                  <strong className="c-total">{money(unit * l.quantity)}</strong>
                </li>
              );
            })}
          </ul>
        </div>
        <aside className="c-summary">
          <h2>Order summary</h2>
          <p>
            Subtotal <span>{money(subtotal)}</span>
          </p>
          <p>
            Shipping <span>{shipping ? money(shipping) : "Free"}</span>
          </p>
          <p className="c-grand">
            Total <span>{money(subtotal + shipping)}</span>
          </p>
          <a className="button" href="#/checkout">
            Continue to checkout <span>→</span>
          </a>
          <small>
            Prices and stock are confirmed again at checkout, where your
            available payment options are shown.
          </small>
        </aside>
      </div>
      <section className="c-more">
        <div className="section-head">
          <p className="eyebrow">Complete the look</p>
          <h2>
            You may <em>also like</em>
          </h2>
        </div>
        <MiniGrid exclude={cart.map((l) => l.product.id)} />
      </section>
    </div>
  );
}
function Empty({
  title,
  href,
  action,
}: {
  title: string;
  href: string;
  action: string;
}) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      <a className="button" href={href}>
        {action} →
      </a>
    </div>
  );
}
function Checkout({
  cart,
  user,
  settings,
  subtotal,
  shipping,
  onSuccess,
}: {
  cart: Line[];
  user: User | null;
  settings: Settings;
  subtotal: number;
  shipping: number;
  onSuccess: (o: Order) => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [requestId, setRequestId] = useState(() => createRequestId());
  const [coupon, setCoupon] = useState<{ code: string; discount: number } | null>(null);
  const total = Math.round((subtotal - (coupon?.discount || 0) + shipping) * 100) / 100;
  const form = useRef<HTMLFormElement>(null);
  // A saved order keeps its price, so a different coupon needs a new order.
  const changeCoupon = (c: typeof coupon) => {
    setCoupon(c);
    setRequestId(createRequestId());
    setError("");
  };
  // Whether the courier delivers to the PIN code. Empty while unknown, which never stops an order.
  const [pinCheck, setPinCheck] = useState<"" | "yes" | "no">("");
  const checkPin = async (input: HTMLInputElement) => {
    const pin = input.value;
    setPinCheck("");
    input.setCustomValidity("");
    if (!/^[1-9]\d{5}$/.test(pin)) return;
    try {
      const r = await api<{ checked: boolean; serviceable: boolean }>("/shipping/pincode/" + pin);
      if (!r.checked || input.value !== pin) return;
      setPinCheck(r.serviceable ? "yes" : "no");
      if (!r.serviceable) input.setCustomValidity(PIN_REFUSED);
    } catch {
      // The server checks again when the order is placed.
    }
  };
  // Guests prove the order is theirs (retries, online payment) with this random key.
  const [guestKey] = useState(() => createRequestId());
  const guest = user ? {} : { guestKey };
  useEffect(() => {
    if (cart.length)
      track("InitiateCheckout", {
        value: subtotal + shipping,
        content_ids: cart.map((l) => l.product.sku),
        content_type: "product",
        num_items: cart.reduce((n, l) => n + l.quantity, 0),
      });
    // Once per visit to the checkout page.
  }, []);
  const [paymentOptions, setPaymentOptions] = useState<PaymentOptions>({
    enabled: false,
    mode: "test",
    codEnabled: false,
    configured: false,
  });
  const [paymentMode, setPaymentMode] = useState("");
  useEffect(() => {
    api<PaymentOptions>("/payments/options")
      .then((o) => {
        setPaymentOptions(o);
        setPaymentMode(
          o.enabled
            ? "razorpay"
            : o.codEnabled
              ? "cod"
              : settings.acceptManualOrders
                ? "manual"
                : "",
        );
      })
      .catch((e) => setError(e.message));
  }, [settings.acceptManualOrders]);
  const modes = [
    paymentOptions.enabled && {
      id: "razorpay",
      title: "Pay online",
      note: "UPI, cards, netbanking and more, securely through Razorpay.",
      badge: paymentOptions.mode === "test" ? "Test mode" : "",
    },
    paymentOptions.codEnabled && {
      id: "cod",
      title: "Cash on Delivery",
      note: "Pay when your order arrives. Nothing is charged now.",
      badge: "",
    },
    settings.acceptManualOrders && {
      id: "manual",
      title: "Request order",
      note: "The store confirms availability before any payment. Nothing is charged now.",
      badge: "",
    },
  ].filter(Boolean) as { id: string; title: string; note: string; badge: string }[];
  if (!cart.length)
    return (
      <div className="cart">
        <section className="c-empty">
          <div className="c-empty-icon s-rise">
            <Icon name="bag" />
          </div>
          <h1 className="s-rise" style={cssVar("--d", "0.08s")}>
            Your bag is <em>empty.</em>
          </h1>
          <p className="s-rise" style={cssVar("--d", "0.16s")}>
            Add a piece or two, then come back to check out.
          </p>
          <a className="button s-rise" style={cssVar("--d", "0.24s")} href="#/shop">
            Discover the collection <span>→</span>
          </a>
        </section>
      </div>
    );
  const count = cart.reduce((n, l) => n + l.quantity, 0);
  return (
    <div className="checkout">
      <section className="k-head">
        <a className="k-back" href="#/cart">
          ← Back to bag
        </a>
        <p className="eyebrow">SECURE CHECKOUT</p>
        <h1>
          Almost <em>yours.</em>
        </h1>
        <ol className="k-steps" aria-label="Checkout progress">
          <li className="done">Bag</li>
          <li className="current" aria-current="step">
            Details
          </li>
          <li>Confirmation</li>
        </ol>
      </section>
      <form
        className="k-layout"
        ref={form}
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          setBusy(true);
          const d = Object.fromEntries(new FormData(e.currentTarget));
          // The radio group only drives paymentMode state; it is not an API field.
          delete d.paymentChoice;
          // The "chose payment" step of the purchase journey (GA4 add_payment_info).
          track(
            "AddPaymentInfo",
            {
              value: total,
              content_ids: cart.map((l) => l.product.sku),
              content_type: "product",
              num_items: cart.reduce((n, l) => n + l.quantity, 0),
            },
            undefined,
            paymentMode,
          );
          try {
            const order = await api<Order>(
              "/orders",
              send("POST", {
                ...d,
                requestId,
                paymentMode,
                ...(coupon ? { couponCode: coupon.code, couponDiscount: coupon.discount } : {}),
                ...guest,
                // Lets the server report this purchase to Meta, only if the shopper agreed.
                consent: adsConsentGiven(),
                pageUrl: location.href,
                items: cart.map((l) => ({
                  productId: l.product.id,
                  quantity: l.quantity,
                })),
              }),
            );
            if (paymentMode === "razorpay") {
              const gateway = await api<{
                keyId: string;
                providerOrderId: string;
                amount: number;
                currency: string;
                mode: string;
              }>("/payments/create", send("POST", { orderId: order.id, ...guest }));
              const response = await openRazorpay(gateway, {
                name: order.name,
                email: order.email,
                phone: order.phone,
              });
              const verified = await api<Order>(
                "/payments/verify",
                send("POST", { orderId: order.id, ...guest, ...response }),
              );
              onSuccess(verified);
            } else onSuccess(order);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="k-main">
          <section className="k-card" style={cssVar("--i", 0)}>
            <h2>
              <span>1</span> Contact
            </h2>
            {!user && (
              <p className="k-note">
                No account needed. Already have one?{" "}
                <a className="text-link" href="#/account">
                  Sign in
                </a>{" "}
                to keep this order in your history.
              </p>
            )}
            <label>
              Full name
              <input
                name="name"
                required
                minLength={2}
                maxLength={100}
                defaultValue={user?.name}
                autoComplete="name"
              />
            </label>
            <div className="form-grid">
              <label>
                Email
                <input
                  name="email"
                  type="email"
                  required
                  maxLength={254}
                  defaultValue={user?.email}
                  autoComplete="email"
                />
              </label>
              <label>
                Mobile number
                <div className="k-phone">
                  <span>+91</span>
                  <input
                    name="phone"
                    type="tel"
                    inputMode="numeric"
                    pattern="[6-9][0-9]{9}"
                    title="10 digits, starting with 6, 7, 8 or 9"
                    placeholder="98765 43210"
                    required
                    autoComplete="tel-national"
                  />
                </div>
              </label>
            </div>
          </section>
          <section className="k-card" style={cssVar("--i", 1)}>
            <h2>
              <span>2</span> Delivery address
            </h2>
            <label>
              Street address
              <textarea
                name="address"
                required
                minLength={10}
                maxLength={500}
                placeholder="House / flat number, street, area, landmark"
                autoComplete="street-address"
              />
            </label>
            <div className="k-grid-3">
              <label>
                City
                <input
                  name="city"
                  required
                  minLength={2}
                  maxLength={100}
                  autoComplete="address-level2"
                />
              </label>
              <label>
                State
                <input
                  name="state"
                  list="in-states"
                  required
                  minLength={2}
                  maxLength={100}
                  autoComplete="address-level1"
                />
                <datalist id="in-states">
                  {indianStates.map((st) => (
                    <option key={st} value={st} />
                  ))}
                </datalist>
              </label>
              <label>
                PIN code
                <input
                  name="pin"
                  inputMode="numeric"
                  pattern="[1-9][0-9]{5}"
                  title="6-digit Indian PIN code"
                  required
                  autoComplete="postal-code"
                  aria-invalid={pinCheck === "no"}
                  aria-describedby="pin-check"
                  onChange={(e) => checkPin(e.currentTarget)}
                />
              </label>
            </div>
            <p id="pin-check" role="status" className={pinCheck === "no" ? "error" : "k-pin-ok"}>
              {pinCheck === "no" ? PIN_REFUSED : pinCheck === "yes" ? "✓ We deliver to this PIN code." : ""}
            </p>
          </section>
          <section className="k-card" style={cssVar("--i", 2)}>
            <h2>
              <span>3</span> Payment
            </h2>
            {modes.length ? (
              <div className="k-modes" role="radiogroup" aria-label="Payment mode">
                {modes.map((m) => (
                  <label key={m.id} className={"k-mode" + (paymentMode === m.id ? " on" : "")}>
                    <input
                      type="radio"
                      name="paymentChoice"
                      value={m.id}
                      checked={paymentMode === m.id}
                      onChange={() => setPaymentMode(m.id)}
                      required
                    />
                    <span className="k-radio" aria-hidden="true" />
                    <span className="k-mode-text">
                      <b>
                        {m.title}
                        {m.badge && <i>{m.badge}</i>}
                      </b>
                      <small>{m.note}</small>
                    </span>
                  </label>
                ))}
              </div>
            ) : (
              <div className="k-closed" role="status">
                <b>Online ordering isn't open yet.</b>
                <p>
                  No payment method is enabled for this store right now. Please
                  enquire on WhatsApp or contact the store, and we'll help you
                  with your selection.
                </p>
                <a className="text-link" href="#/policy/contact">
                  Contact the store →
                </a>
              </div>
            )}
            {paymentMode && (
              <p className="k-note">
                {paymentMode === "razorpay"
                  ? paymentOptions.mode === "test"
                    ? "Razorpay is in test mode — no real money is collected."
                    : "You'll pay in Razorpay's secure window. Your order is confirmed once the payment is verified."
                  : "This order stays unpaid until the store settles it with you."}
              </p>
            )}
            {paymentMode && (
              <label className="check k-agree">
                <input type="checkbox" required />
                {paymentMode === "razorpay"
                  ? "I agree to submit this order and continue to secure checkout."
                  : "I understand that no online payment is collected for this mode."}
              </label>
            )}
          </section>
        </div>
        <aside className="k-summary">
          <h2>
            Your order <small>{count} {count === 1 ? "item" : "items"}</small>
          </h2>
          <ul className="k-items">
            {cart.map((l) => (
              <li key={l.product.id}>
                <span className="k-thumb">
                  <img src={l.product.image} alt="" {...responsive(l.product.image, "80px")} />
                  <b>{l.quantity}</b>
                </span>
                <span className="k-item-name">
                  {l.product.name}
                  <small>{l.product.category}</small>
                </span>
                <span>{money((l.product.salePrice ?? l.product.price) * l.quantity)}</span>
              </li>
            ))}
          </ul>
          <CouponBox
            applied={coupon}
            busy={busy}
            onChange={changeCoupon}
            check={(code) => {
              const d = new FormData(form.current!);
              return api("/coupons/check", send("POST", {
                code,
                phone: d.get("phone"),
                email: d.get("email"),
                items: cart.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
              }));
            }}
          />
          <p>
            Subtotal <span>{money(subtotal)}</span>
          </p>
          {coupon && (
            <p className="k-discount">
              Coupon {coupon.code} <span>−{money(coupon.discount)}</span>
            </p>
          )}
          <p>
            Shipping <span>{shipping ? money(shipping) : "Free"}</span>
          </p>
          <p className="c-grand">
            Total <span>{money(total)}</span>
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="button" disabled={busy || !paymentMode}>
            {busy
              ? "Processing…"
              : paymentMode === "razorpay"
                ? "Continue to payment"
                : paymentMode === "cod"
                  ? "Place Cash on Delivery order"
                  : paymentMode === "manual"
                    ? "Request order confirmation"
                    : "Ordering unavailable"}{" "}
            {!busy && paymentMode && <span>→</span>}
          </button>
          <small className="k-secure">
            Prices and stock are checked by the store when you place the order.
          </small>
        </aside>
      </form>
    </div>
  );
}
const PIN_REFUSED = "Sorry, our courier doesn't deliver to this PIN code yet.";
/** The coupon field in the order summary. Not a form of its own: it sits inside the checkout form. */
function CouponBox({
  applied,
  busy,
  check,
  onChange,
}: {
  applied: { code: string; discount: number } | null;
  busy: boolean;
  check: (code: string) => Promise<{ code: string; discount: number }>;
  onChange: (c: { code: string; discount: number } | null) => void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  if (applied)
    return (
      <div className="k-coupon on">
        <span role="status">
          <b>{applied.code}</b> applied. You save {money(applied.discount)}.
        </span>
        <button type="button" className="text-link" disabled={busy} onClick={() => onChange(null)}>
          Remove
        </button>
      </div>
    );
  const apply = async () => {
    if (!code.trim() || checking || busy) return;
    setError("");
    setChecking(true);
    try {
      onChange(await check(code));
      setCode("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setChecking(false);
    }
  };
  return (
    <div className="k-coupon">
      <input
        aria-label="Coupon code"
        aria-invalid={!!error}
        aria-describedby={error ? "coupon-error" : undefined}
        placeholder="Coupon code"
        autoComplete="off"
        autoCapitalize="characters"
        maxLength={30}
        value={code}
        onChange={(e) => {
          setCode(e.target.value.toUpperCase());
          setError("");
        }}
        onKeyDown={(e) => {
          // Enter applies the code instead of placing the order.
          if (e.key !== "Enter") return;
          e.preventDefault();
          void apply();
        }}
      />
      <button type="button" disabled={checking || busy || !code.trim()} onClick={() => void apply()}>
        {checking ? "Checking…" : "Apply"}
      </button>
      {error && (
        <p className="error" id="coupon-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
const indianStates = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat",
  "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh",
  "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan",
  "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
  "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
];
const orderStatusText: Record<string, string> = {
  PendingPayment: "Awaiting payment",
  PendingManualConfirmation: "Awaiting store confirmation",
  Confirmed: "Confirmed",
  Processing: "Being prepared",
  Shipped: "Shipped",
  Delivered: "Delivered",
  Returned: "Returned to the store",
  Cancelled: "Cancelled",
};
const paymentText = (o: Order) =>
  o.paymentStatus === "Paid"
    ? "Paid"
    : o.paymentStatus === "RefundRequired"
      ? "Refund due"
      : o.paymentMode === "cod"
        ? "Pay on delivery"
        : "Not paid yet";
function Confirmation() {
  let o: Order | null = null;
  try {
    o = JSON.parse(sessionStorage.getItem("zouba-last-order") || "null");
  } catch {}
  return (
    <section className="page prose">
      <p className="eyebrow">THANK YOU</p>
      <h1>{o ? "Your request is with us." : "Your orders, all together."}</h1>
      {o && (
        <>
          <p>
            Order reference: <strong>{o.id}</strong>
          </p>
          <p>
            {money(o.total)} · {orderStatusText[o.status] || o.status} · Payment:{" "}
            <b>{paymentText(o)}</b>
          </p>
          <p>
            {o.paymentStatus === "Paid"
              ? "Your payment was received and verified."
              : o.paymentMode === "cod"
                ? `Cash on Delivery: please keep ${money(o.total)} ready when your order arrives. The store will confirm your order shortly.`
                : o.paymentMode === "razorpay"
                  ? "Your payment hasn't been confirmed yet. You can retry it from your orders."
                  : "The store will confirm availability and contact you about payment. Nothing has been charged."}
          </p>
        </>
      )}
      {o?.guest ? (
        <>
          <p className="muted">
            Please keep your order reference. The store will contact you on the phone number and email you gave.
          </p>
          <a className="button" href="#/shop">
            Continue shopping →
          </a>
        </>
      ) : (
        <a className="button" href="#/account">
        View my orders →
      </a>
      )}
    </section>
  );
}
function Account({
  user,
  setUser,
}: {
  user: User | null;
  setUser: (u: User | null) => void;
}) {
  const [mode, setMode] = useState("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  useEffect(() => {
    if (user)
      api<Order[]>("/orders")
        .then(setOrders)
        .catch((e) => setError(e.message));
  }, [user]);
  return (
    <section className="page">
      <p className="eyebrow">YOUR ZOUBA</p>
      <h1>
        {user ? "Hello, " + user.name : "Welcome to your little jewellery box."}
      </h1>
      {user ? (
        <>
          <p>{user.email}</p>
          <div className="button-row">
            {user.role === "Admin" && (
              <a className="button" href="#/admin">
                Open store administration →
              </a>
            )}
            <button
              className="button outline"
              onClick={async () => {
                try {
                  await api("/auth/logout", { method: "POST" });
                  setUser(null);
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              Sign out
            </button>
          </div>
          <h2>Order history</h2>
          {error && <p className="error">{error}</p>}
          {!orders.length ? (
            <p>No orders to show yet.</p>
          ) : (
            orders.map((o) => (
              <article className="order-card" key={o.id}>
                <h3>{o.id}</h3>
                <p>
                  {new Date(o.createdAt).toLocaleDateString("en-IN")} ·{" "}
                  {orderStatusText[o.status] || o.status} · {paymentText(o)}
                </p>
                {o.items.map((l, i) => (
                  <p key={i}>
                    {l.name} × {l.quantity} — {money(l.unitPrice * l.quantity)}
                  </p>
                ))}
                {!!o.discount && (
                  <p>
                    Coupon {o.couponCode} — −{money(o.discount)}
                  </p>
                )}
                <b>{money(o.total)}</b>
                {o.shipment?.mode === "live" && (
                  <p>
                    Delhivery tracking number:{" "}
                    <a className="text-link" href={trackingUrl(o.shipment.waybill)} target="_blank" rel="noreferrer">
                      {o.shipment.waybill}
                    </a>
                  </p>
                )}
                {o.paymentMode === "razorpay" &&
                  o.paymentStatus === "Unpaid" &&
                  o.status !== "Cancelled" && (
                    <button
                      className="button outline"
                      onClick={async () => {
                        try {
                          const gateway = await api<{
                            keyId: string;
                            providerOrderId: string;
                            amount: number;
                            currency: string;
                            mode: string;
                          }>(
                            "/payments/create",
                            send("POST", { orderId: o.id }),
                          );
                          const result = await openRazorpay(gateway, {
                            name: o.name,
                            email: o.email,
                            phone: o.phone,
                          });
                          await api(
                            "/payments/verify",
                            send("POST", { orderId: o.id, ...result }),
                          );
                          setOrders(await api<Order[]>("/orders"));
                          setError("Payment verified by the server.");
                        } catch (e) {
                          setError((e as Error).message);
                        }
                      }}
                    >
                      Retry / check Razorpay payment
                    </button>
                  )}
              </article>
            ))
          )}
        </>
      ) : (
        <form
          className="account-form form-panel"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            const data = Object.fromEntries(new FormData(e.currentTarget));
            try {
              if (mode === "register") {
                await api("/auth/register", send("POST", data));
                setMode("login");
                setError("Account created. Please sign in.");
              } else if (mode === "recovery") {
                const r = await api<{ message: string }>(
                  "/auth/recovery",
                  send("POST", data),
                );
                setError(r.message);
              } else
                setUser(await api<User>("/auth/login", send("POST", data)));
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h2>
            {mode === "register"
              ? "Create an account"
              : mode === "recovery"
                ? "Account assistance"
                : "Sign in"}
          </h2>
          {mode !== "recovery" && (
            <GoogleButton
              onSignedIn={setUser}
              onError={setError}
              divider={mode === "register" ? "or create one with your email" : "or sign in with your email"}
            />
          )}
          {mode === "register" && (
            <label>
              Your name
              <input name="name" required maxLength={100} autoComplete="name" />
            </label>
          )}
          <label>
            Email
            <input name="email" type="email" required autoComplete="email" />
          </label>
          {mode !== "recovery" && (
            <label>
              Password
              <input
                name="password"
                type="password"
                required
                minLength={mode === "register" ? 12 : 1}
                maxLength={128}
                autoComplete={
                  mode === "register" ? "new-password" : "current-password"
                }
              />
              {mode === "register" && (
                <small>Use at least 12 characters.</small>
              )}
            </label>
          )}
          {error && (
            <p role="status" className="callout">
              {error}
            </p>
          )}
          <button className="button full" disabled={busy}>
            {busy
              ? "Please wait…"
              : mode === "register"
                ? "Create account"
                : mode === "recovery"
                  ? "Get assistance"
                  : "Sign in →"}
          </button>
          <div className="account-links">
            <button
              type="button"
              onClick={() => {
                setMode(mode === "register" ? "login" : "register");
                setError("");
              }}
            >
              {mode === "register"
                ? "Already have an account?"
                : "New here? Create an account"}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("recovery");
                setError("");
              }}
            >
              Forgot password?
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
