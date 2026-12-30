import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./admin.css";
import { GoogleButton } from "../google";
import {
  type Category,
  type Order,
  type Product,
  type Settings,
  type User,
  api,
  money,
  send,
} from "../lib";
import {
  StoreConfiguration,
  PaymentsConfiguration,
  MarketingConfiguration,
  contentOf,
  assetOf,
} from "../AdminConfiguration";
import {
  Card,
  EmptyState,
  Icon,
  LOW_STOCK,
  StatusPill,
  Thumb,
  cashPending,
  needsAction,
  shortId,
  statusLabel,
  timeAgo,
  paymentModeLabel,
} from "./ui";
import { OrderDetail, OrdersList } from "./Orders";
import { CustomerDetail, CustomersList } from "./Customers";
import { ShippingPage } from "./Shipping";
import { UsersPage } from "./Users";
import { CouponsPage } from "./Coupons";
import { Analytics } from "./analytics/Analytics";
import {
  Categories,
  Inventory,
  ProductEditor,
  ProductsList,
} from "./Products";

export type Overview = {
  orders: number;
  customers: number;
  products: number;
  paidSales: number;
  lowStock: Product[];
};
export type Notify = (message: string, tone?: "good" | "bad") => void;
export type AdminData = {
  products: Product[];
  orders: Order[];
  categories: Category[];
  overview: Overview | null;
  reload: () => void;
  /** Refetches just the categories (e.g. after creating one) and returns the new list. */
  reloadCategories: () => Promise<Category[]>;
  notify: Notify;
};

const nav: { group: string; items: [id: string, label: string][] }[] = [
  {
    group: "Store",
    items: [
      ["overview", "Overview"],
      ["orders", "Orders"],
      ["customers", "Customers"],
      ["users", "Users"],
      ["products", "Products"],
      ["inventory", "Inventory"],
      ["categories", "Categories"],
      ["coupons", "Coupons"],
    ],
  },
  { group: "Insights", items: [["analytics", "Analytics"], ["reports", "Sales reports"]] },
  {
    group: "Configure",
    items: [
      ["payments", "Payments"],
      ["shipping", "Shipping"],
      ["marketing", "Marketing"],
      ["settings", "Settings"],
    ],
  },
];
const intro: Record<string, string> = {
  orders: "Confirm, fulfil and track every order request.",
  customers: "Everyone who has registered, with their contact details and orders.",
  users: "Accounts that can sign in: add administrators, change roles, turn accounts off and set new passwords.",
  products: "Your catalogue: pricing, visibility and product details.",
  inventory: "Keep stock levels accurate so customers only buy what you have.",
  categories: "How products are grouped across the storefront.",
  coupons: "Codes customers type at checkout for money off, on top of any sale price.",
  reports: "Sales and order figures from your recorded orders.",
  analytics: "Visitors, traffic sources, engagement and ecommerce from Google Analytics 4.",
  payments: "How customers pay, and your Razorpay credentials.",
  shipping: "Book Delhivery parcels from your orders and check PIN codes at checkout.",
  marketing: "Facebook and Instagram ads (catalogue, Pixel, Conversions API) and Google Analytics.",
  settings: "Branding, homepage, contact details, shipping and policies.",
};

export function Admin({
  route,
  user,
  authReady,
  setUser,
  settings,
  setSettings,
}: {
  route: string;
  user: User | null;
  authReady: boolean;
  setUser: (u: User | null) => void;
  settings: Settings;
  setSettings: (s: Settings) => void;
}) {
  const [path, query = ""] = route.split("?");
  const [, , section = "overview", sub] = path.split("/");
  const params = new URLSearchParams(query);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [revision, setRevision] = useState(0);
  const [toast, setToast] = useState<{ message: string; tone: string } | null>(
    null,
  );
  const [navOpen, setNavOpen] = useState(false);
  const isAdmin = user?.role === "Admin";
  const notify: Notify = useCallback(
    (message, tone = "good") => setToast({ message, tone }),
    [],
  );
  const reload = useCallback(() => setRevision((r) => r + 1), []);
  const reloadCategories = useCallback(async () => {
    const list = await api<Category[]>("/admin/categories");
    setCategories(list);
    return list;
  }, []);
  useEffect(() => {
    if (!isAdmin) return;
    Promise.all([
      api<Overview>("/admin/overview"),
      api<Product[]>("/admin/products"),
      api<Order[]>("/admin/orders"),
      api<Category[]>("/admin/categories"),
    ])
      .then(([o, p, ord, cats]) => {
        setOverview(o);
        setProducts(p);
        setCategories(cats);
        setOrders(
          [...ord].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      })
      .catch((e) => notify(e.message, "bad"))
      .finally(() => setLoaded(true));
  }, [isAdmin, revision, notify]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => setNavOpen(false), [route]);
  useEffect(() => {
    document.title = "Studio · ZOUBA";
  }, [section]);
  const content = contentOf(settings);
  const logo = assetOf(content.logo, "/assets/logo.svg");

  if (!authReady)
    return (
      <div className="adm adm-center">
        <div className="ad-spinner" aria-label="Loading" />
      </div>
    );
  if (!user) return <SignIn logo={logo} onSignedIn={setUser} />;
  if (!isAdmin)
    return (
      <div className="adm adm-center">
        <div className="ad-auth">
          <img src={logo} alt="ZOUBA" className="ad-auth-logo" />
          <h1>Administrator access only</h1>
          <p>
            You're signed in as {user.email}, which doesn't have administrator
            permission. The admin API enforces this on the server.
          </p>
          <div className="ad-row">
            <a className="ad-btn" href="#/">
              Back to the store
            </a>
            <SignOutButton onSignedOut={() => setUser(null)} />
          </div>
        </div>
      </div>
    );

  const data: AdminData = {
    products,
    orders,
    categories,
    overview,
    reload,
    reloadCategories,
    notify,
  };
  const attention = orders.filter(needsAction).length;
  const current = nav
    .flatMap((g) => g.items)
    .find(([id]) => id === section);
  const title = current?.[1] || "Not found";
  let body: React.ReactNode;
  if (!loaded) body = <div className="ad-spinner" aria-label="Loading" />;
  else if (section === "overview")
    body = <OverviewPage data={data} user={user} settings={settings} />;
  else if (section === "orders")
    body = sub ? (
      <OrderDetail id={sub} data={data} />
    ) : (
      <OrdersList
        key={query}
        data={data}
        initialFilter={params.get("status") || "all"}
      />
    );
  else if (section === "customers")
    body = sub ? <CustomerDetail id={sub} data={data} /> : <CustomersList data={data} />;
  else if (section === "coupons") body = <CouponsPage notify={notify} />;
  else if (section === "users") body = <UsersPage notify={notify} />;
  else if (section === "products")
    body = sub ? (
      <ProductEditor
        key={sub + query}
        id={sub}
        data={data}
        initialCategory={params.get("category") || ""}
      />
    ) : (
      <ProductsList
        key={query}
        data={data}
        initialCategory={params.get("category") || ""}
        initialStatus={params.get("status") || "all"}
      />
    );
  else if (section === "inventory") body = <Inventory data={data} />;
  else if (section === "categories") body = <Categories data={data} />;
  else if (section === "reports") body = <Reports data={data} />;
  else if (section === "analytics") body = <Analytics page={sub} />;
  else if (section === "payments") body = <PaymentsConfiguration />;
  else if (section === "shipping") body = <ShippingPage notify={notify} />;
  else if (section === "marketing") body = <MarketingConfiguration />;
  else if (section === "settings")
    body = (
      <StoreConfiguration
        settings={settings}
        onSave={(s) => {
          setSettings(s);
          notify("Store settings saved. The storefront updates immediately.");
        }}
      />
    );
  else
    body = (
      <EmptyState icon="alert" title="This page doesn't exist.">
        <a className="ad-btn" href="#/admin">
          Go to overview
        </a>
      </EmptyState>
    );
  // Detail pages (an order, a product being edited) render their own heading.
  const showHeading = section !== "overview" && !sub && current;

  return (
    <div className={"adm" + (navOpen ? " nav-open" : "")}>
      <aside className="ad-side" aria-label="Admin navigation">
        <div className="ad-brand">
          <a href="#/admin" aria-label="Studio overview">
            <img src={logo} alt="ZOUBA" />
          </a>
          <span>Studio</span>
          <button
            className="ad-icon-btn ad-side-close"
            aria-label="Close navigation"
            onClick={() => setNavOpen(false)}
          >
            <Icon name="close" />
          </button>
        </div>
        <nav>
          {nav.map((g) => (
            <div className="ad-nav-group" key={g.group}>
              <p>{g.group}</p>
              {g.items.map(([id, label]) => (
                <a
                  key={id}
                  href={"#/admin/" + id}
                  aria-current={section === id ? "page" : undefined}
                >
                  <Icon name={id} />
                  {label}
                  {id === "orders" && attention > 0 && (
                    <b className="ad-badge" aria-label={`${attention} need action`}>
                      {attention}
                    </b>
                  )}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="ad-user">
          <span className="ad-avatar" aria-hidden="true">
            {initials(user.name)}
          </span>
          <span className="ad-user-text">
            <b>{user.name}</b>
            <small>{user.email}</small>
          </span>
          <SignOutButton onSignedOut={() => setUser(null)} compact />
        </div>
      </aside>
      <button
        className="ad-scrim"
        tabIndex={-1}
        aria-label="Close navigation"
        onClick={() => setNavOpen(false)}
      />
      <div className="ad-body">
        <header className="ad-top">
          <button
            className="ad-icon-btn ad-menu"
            aria-label="Open navigation"
            onClick={() => setNavOpen(true)}
          >
            <Icon name="menu" />
          </button>
          <GlobalSearch products={products} orders={orders} />
          <a className="ad-btn ghost" href="#/" target="_blank" rel="noreferrer">
            <Icon name="store" />
            <span className="ad-hide-sm">View store</span>
          </a>
        </header>
        <main className="ad-main" id="main" tabIndex={-1}>
          {showHeading && (
            <div className="ad-heading">
              <div>
                <h1>{title}</h1>
                <p>{intro[section]}</p>
              </div>
              {section === "products" && (
                <a className="ad-btn primary" href="#/admin/products/new">
                  <Icon name="plus" /> Add product
                </a>
              )}
            </div>
          )}
          {body}
        </main>
      </div>
      {toast && (
        <div className={"ad-toast " + toast.tone} role="status">
          <Icon name={toast.tone === "bad" ? "alert" : "check"} />
          {toast.message}
          <button
            className="ad-icon-btn"
            aria-label="Dismiss"
            onClick={() => setToast(null)}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "A";

function SignOutButton({
  onSignedOut,
  compact,
}: {
  onSignedOut: () => void;
  compact?: boolean;
}) {
  return (
    <button
      className={compact ? "ad-icon-btn" : "ad-btn"}
      aria-label="Sign out"
      title="Sign out"
      onClick={async () => {
        await api("/auth/logout", { method: "POST" }).catch(() => {});
        onSignedOut();
      }}
    >
      <Icon name="logout" />
      {!compact && "Sign out"}
    </button>
  );
}

function SignIn({
  logo,
  onSignedIn,
}: {
  logo: string;
  onSignedIn: (u: User) => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="adm adm-center">
      <form
        className="ad-auth"
        onSubmit={async (e) => {
          e.preventDefault();
          const d = Object.fromEntries(new FormData(e.currentTarget));
          setBusy(true);
          setError("");
          try {
            onSignedIn(await api<User>("/auth/login", send("POST", d)));
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <img src={logo} alt="ZOUBA" className="ad-auth-logo" />
        <h1>Sign in to Studio</h1>
        <p>Manage your products, orders and store settings.</p>
        <GoogleButton onSignedIn={onSignedIn} onError={setError} />
        <label className="ad-field">
          <span>Email</span>
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label className="ad-field">
          <span>Password</span>
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        {error && (
          <p className="ad-inline-error" role="alert">
            {error}
          </p>
        )}
        <button className="ad-btn primary block" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <a className="ad-link" href="#/">
          ← Back to the store
        </a>
      </form>
    </div>
  );
}

function GlobalSearch({
  products,
  orders,
}: {
  products: Product[];
  orders: Order[];
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const term = q.trim().toLowerCase();
  const results = useMemo(() => {
    if (!term) return [];
    const p = products
      .filter((x) => (x.name + " " + x.sku).toLowerCase().includes(term))
      .slice(0, 5)
      .map((x) => ({
        href: "#/admin/products/" + x.id,
        title: x.name,
        meta: x.sku + " · " + x.category,
        image: x.image,
        kind: "Product",
      }));
    const o = orders
      .filter((x) =>
        (x.id + " " + x.name + " " + x.email).toLowerCase().includes(term),
      )
      .slice(0, 5)
      .map((x) => ({
        href: "#/admin/orders/" + x.id,
        title: shortId(x.id) + " · " + x.name,
        meta: money(x.total) + " · " + statusLabel(x.status),
        image: "",
        kind: "Order",
      }));
    return [...p, ...o];
  }, [term, products, orders]);
  useEffect(() => {
    const close = (e: MouseEvent) =>
      !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return (
    <div className="ad-search" ref={box}>
      <Icon name="search" />
      <input
        type="search"
        placeholder="Search products and orders"
        aria-label="Search products and orders"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
      />
      {open && term && (
        <div className="ad-search-pop" role="listbox">
          {results.length ? (
            results.map((r) => (
              <a
                key={r.href}
                href={r.href}
                role="option"
                aria-selected="false"
                onClick={() => {
                  setOpen(false);
                  setQ("");
                }}
              >
                {r.image ? (
                  <Thumb src={r.image} size={32} />
                ) : (
                  <span className="ad-search-icon">
                    <Icon name="orders" size={16} />
                  </span>
                )}
                <span>
                  <b>{r.title}</b>
                  <small>{r.meta}</small>
                </span>
                <em>{r.kind}</em>
              </a>
            ))
          ) : (
            <p>No products or orders match “{q.trim()}”.</p>
          )}
        </div>
      )}
    </div>
  );
}

type PaymentSummary = { enabled: boolean; codEnabled: boolean };

function OverviewPage({
  data,
  user,
  settings,
}: {
  data: AdminData;
  user: User;
  settings: Settings;
}) {
  const { products, orders, overview } = data;
  const [payments, setPayments] = useState<PaymentSummary | null>(null);
  useEffect(() => {
    api<PaymentSummary>("/admin/payments")
      .then(setPayments)
      .catch(() => {});
  }, []);
  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const toConfirm = orders.filter(
    (o) => o.status === "PendingManualConfirmation",
  ).length;
  const refunds = orders.filter((o) => o.paymentStatus === "RefundRequired")
    .length;
  const cashDue = orders.filter(cashPending).length;
  const toShip = orders.filter(
    (o) => o.status === "Confirmed" || o.status === "Processing",
  ).length;
  const open = orders.filter(
    (o) => !["Delivered", "Returned", "Cancelled"].includes(o.status),
  ).length;
  const paidCount = orders.filter((o) => o.paymentStatus === "Paid").length;
  const active = products.filter((p) => p.active);
  const out = active.filter((p) => p.stock === 0);
  const low = active.filter((p) => p.stock > 0 && p.stock <= LOW_STOCK);
  const demo = products.filter((p) => p.isDemo).length;
  const content = contentOf(settings);
  const checklist: [done: boolean, label: string, href: string][] = [
    [
      demo === 0,
      demo
        ? `Replace the ${demo} demo products with your own`
        : "Catalogue uses your own products",
      "#/admin/products?status=demo",
    ],
    [!!settings.supportEmail, "Add a customer support email", "#/admin/settings"],
    [!!settings.whatsApp, "Connect WhatsApp enquiries", "#/admin/settings"],
    [
      !!content.businessAddress && !!content.supportPhone,
      "Publish your business address and phone",
      "#/admin/settings",
    ],
    [
      !!payments &&
        (payments.enabled || payments.codEnabled || settings.acceptManualOrders),
      "Choose how customers pay",
      "#/admin/payments",
    ],
  ];
  const done = checklist.filter(([d]) => d).length;
  const summary = [
    toConfirm && `${toConfirm} order${toConfirm > 1 ? "s" : ""} to confirm`,
    cashDue && `${cashDue} awaiting cash`,
    out.length && `${out.length} product${out.length > 1 ? "s" : ""} out of stock`,
    low.length && `${low.length} running low`,
  ].filter(Boolean);
  const kpis: [string, string | number, string, string][] = [
    ["revenue", money(overview?.paidSales || 0), "Paid revenue", `${paidCount} paid order${paidCount === 1 ? "" : "s"}`],
    ["orders", open, "Open orders", `${overview?.orders || 0} orders in total`],
    ["users", overview?.customers || 0, "Customers", "Registered accounts"],
    ["products", overview?.products || 0, "Active products", `${products.length - active.length} archived · ${demo} demo`],
  ];
  return (
    <div className="ad-stack">
      <div className="ad-hero">
        <div>
          <p className="ad-eyebrow">
            {new Date().toLocaleDateString("en-IN", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </p>
          <h1>
            {greeting}
            {user.name && user.name !== "Store administrator"
              ? ", " + user.name.split(" ")[0]
              : ""}
          </h1>
          <p>
            {summary.length
              ? summary.join(" · ")
              : "Everything is up to date. Nothing needs your attention."}
          </p>
        </div>
        <div className="ad-row">
          <a className="ad-btn" href="#/admin/orders">
            Review orders
          </a>
          <a className="ad-btn primary" href="#/admin/products/new">
            <Icon name="plus" /> Add product
          </a>
        </div>
      </div>
      <div className="ad-kpis">
        {kpis.map(([icon, value, label, note]) => {
          const inner = (
            <>
              <span className="ad-kpi-icon">
                <Icon name={icon} />
              </span>
              <small>{label}</small>
              <strong>{value}</strong>
              <span>{note}</span>
            </>
          );
          return label === "Customers" ? (
            <a className="ad-kpi link" key={label} href="#/admin/customers">
              {inner}
            </a>
          ) : (
            <article className="ad-kpi" key={label}>
              {inner}
            </article>
          );
        })}
      </div>
      <div className="ad-grid-2">
        <Card
          title="Recent orders"
          action={
            <a className="ad-link" href="#/admin/orders">
              View all <Icon name="chevron" size={14} />
            </a>
          }
          pad={false}
        >
          {orders.length ? (
            <ul className="ad-list">
              {orders.slice(0, 6).map((o) => (
                <li key={o.id}>
                  <a href={"#/admin/orders/" + o.id}>
                    <span className="ad-avatar sm" aria-hidden="true">
                      {initials(o.name)}
                    </span>
                    <span className="ad-list-main">
                      <b>{o.name}</b>
                      <small>
                        {shortId(o.id)} · {timeAgo(o.createdAt)}
                      </small>
                    </span>
                    <StatusPill status={o.status} />
                    <span className="ad-num">{money(o.total)}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="orders" title="No orders yet">
              <p>New order requests will appear here.</p>
            </EmptyState>
          )}
        </Card>
        <Card title="Needs attention">
          <ul className="ad-tasks">
            <Task
              count={toConfirm}
              label="Orders awaiting confirmation"
              href="#/admin/orders?status=PendingManualConfirmation"
            />
            <Task
              count={toShip}
              label="Orders to pack and ship"
              href="#/admin/orders?status=fulfil"
            />
            <Task
              count={cashDue}
              label="Delivered orders awaiting cash"
              href="#/admin/orders?status=cash"
            />
            <Task
              count={refunds}
              label="Refunds due on cancelled orders"
              href="#/admin/orders?status=refund"
              tone="bad"
            />
            <Task
              count={out.length}
              label="Products out of stock"
              href="#/admin/inventory"
              tone="bad"
            />
            <Task
              count={low.length}
              label={`Products with ${LOW_STOCK} or fewer left`}
              href="#/admin/inventory"
            />
          </ul>
        </Card>
      </div>
      <div className="ad-grid-2">
        <Card
          title="Low stock"
          action={
            <a className="ad-link" href="#/admin/inventory">
              Manage inventory <Icon name="chevron" size={14} />
            </a>
          }
          pad={false}
        >
          {out.length + low.length ? (
            <ul className="ad-list">
              {[...out, ...low].slice(0, 6).map((p) => (
                <li key={p.id}>
                  <a href={"#/admin/products/" + p.id}>
                    <Thumb src={p.image} />
                    <span className="ad-list-main">
                      <b>{p.name}</b>
                      <small>{p.sku}</small>
                    </span>
                    <span className="ad-meter" aria-hidden="true">
                      <i
                        className={p.stock === 0 ? "bad" : "warn"}
                        style={{ width: Math.max(4, (p.stock / LOW_STOCK) * 100) + "%" }}
                      />
                    </span>
                    <span className="ad-num">
                      {p.stock === 0 ? "Out" : p.stock + " left"}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="inventory" title="Stock looks healthy">
              <p>Every active product has more than {LOW_STOCK} units.</p>
            </EmptyState>
          )}
        </Card>
        <Card
          title="Launch checklist"
          action={
            <span className="ad-muted">
              {done} of {checklist.length} done
            </span>
          }
        >
          <div className="ad-progress" aria-hidden="true">
            <i style={{ width: (done / checklist.length) * 100 + "%" }} />
          </div>
          <ul className="ad-checklist">
            {checklist.map(([ok, label, href]) => (
              <li key={label} className={ok ? "done" : ""}>
                <span className="ad-check" aria-label={ok ? "Done" : "To do"}>
                  {ok && <Icon name="check" size={13} />}
                </span>
                {ok ? (
                  <span>{label}</span>
                ) : (
                  <a href={href}>
                    {label} <Icon name="chevron" size={14} />
                  </a>
                )}
              </li>
            ))}
          </ul>
          <p className="ad-note">
            Live payments stay locked on this development server.
          </p>
        </Card>
      </div>
    </div>
  );
}

function Task({
  count,
  label,
  href,
  tone = "warn",
}: {
  count: number;
  label: string;
  href: string;
  tone?: string;
}) {
  return (
    <li className={count ? "" : "clear"}>
      <a href={href}>
        <span className={"ad-count " + (count ? tone : "")}>{count}</span>
        {label}
        <Icon name="chevron" size={14} />
      </a>
    </li>
  );
}

function Reports({ data }: { data: AdminData }) {
  const { orders, products, overview } = data;
  const [table, setTable] = useState(false);
  const paid = orders.filter((o) => o.paymentStatus === "Paid");
  const live = orders.filter((o) => o.status !== "Cancelled" && o.status !== "Returned");
  const openValue = live
    .filter((o) => o.paymentStatus !== "Paid")
    .reduce((n, o) => n + o.total, 0);
  const paidTotal = overview?.paidSales || 0;
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (13 - i));
    return d;
  });
  const daily = days.map((d) => {
    const next = d.getTime() + 86400000;
    const list = paid.filter((o) => {
      const t = new Date(o.createdAt).getTime();
      return t >= d.getTime() && t < next;
    });
    return {
      label: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
      value: list.reduce((n, o) => n + o.total, 0),
      count: list.length,
    };
  });
  const maxDay = Math.max(...daily.map((d) => d.value));
  // Eight statuses grouped into four stages, so each slice keeps a distinct colour.
  const stage = (s: string) =>
    s === "PendingManualConfirmation" || s === "PendingPayment"
      ? "waiting"
      : s === "Delivered"
        ? "delivered"
        : s === "Cancelled" || s === "Returned"
          ? "cancelled"
          : "progress";
  const byStatus: Slice[] = [
    { key: "waiting", label: "Awaiting confirmation or payment", color: SLICE.yellow },
    { key: "progress", label: "Confirmed, processing or shipped", color: SLICE.blue },
    { key: "delivered", label: "Delivered", color: SLICE.green },
    { key: "cancelled", label: "Cancelled or returned", color: SLICE.magenta },
  ].map((x) => ({ ...x, value: orders.filter((o) => stage(o.status) === x.key).length }));
  const byCategory = salesByCategory(live, products);
  const modes: Slice[] = (
    [
      ["razorpay", SLICE.blue],
      ["cod", SLICE.yellow],
      ["manual", SLICE.magenta],
    ] as const
  ).map(([m, color]) => ({
    key: m,
    label: paymentModeLabel(m),
    color,
    value: orders.filter((o) => (o.paymentMode || "manual") === m).length,
  }));
  const sold = new Map<string, { name: string; units: number; revenue: number; id?: number }>();
  for (const o of live)
    for (const l of o.items) {
      const k = String(l.productId ?? l.name);
      const s = sold.get(k) || { name: l.name, units: 0, revenue: 0, id: l.productId };
      s.units += l.quantity;
      s.revenue += l.unitPrice * l.quantity * afterCoupon(o);
      sold.set(k, s);
    }
  const best = [...sold.values()].sort((a, b) => b.units - a.units).slice(0, 5);
  return (
    <div className="ad-stack">
      <div className="ad-kpis">
        {(
          [
            ["Paid revenue", money(paidTotal), `${paid.length} paid orders`],
            [
              "Average paid order",
              money(paid.length ? paidTotal / paid.length : 0),
              "Across paid orders",
            ],
            ["Unpaid open value", money(openValue), "Orders not yet paid or cancelled"],
            [
              "Cancelled or returned",
              orders.length - live.length,
              `of ${orders.length} orders`,
            ],
          ] as const
        ).map(([label, value, note]) => (
          <article className="ad-kpi plain" key={label}>
            <small>{label}</small>
            <strong>{value}</strong>
            <span>{note}</span>
          </article>
        ))}
      </div>
      <Card
        title="Paid revenue, last 14 days"
        action={
          <button className="ad-btn sm" onClick={() => setTable(!table)}>
            <Icon name={table ? "reports" : "list"} size={16} />
            {table ? "Show chart" : "Show table"}
          </button>
        }
      >
        {table ? (
          <table className="ad-table compact">
            <thead>
              <tr>
                <th>Day</th>
                <th className="r">Paid orders</th>
                <th className="r">Revenue</th>
              </tr>
            </thead>
            <tbody>
              {daily.map((d) => (
                <tr key={d.label}>
                  <td>{d.label}</td>
                  <td className="r">{d.count}</td>
                  <td className="r">{money(d.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : maxDay ? (
          <div className="ad-chart" role="img" aria-label="Daily paid revenue for the last 14 days">
            <div className="ad-chart-axis">
              <span>{money(maxDay)}</span>
              <span>{money(maxDay / 2)}</span>
              <span>₹0</span>
            </div>
            <div className="ad-chart-plot">
              {daily.map((d, i) => (
                <div className="ad-col" key={d.label} tabIndex={0}>
                  <div className="ad-col-track">
                    {d.value > 0 && (
                      <i style={{ height: (d.value / maxDay) * 100 + "%" }} />
                    )}
                  </div>
                  <span className="ad-col-label">
                    {i % 2 === 1 || i === 13 ? d.label : ""}
                  </span>
                  <span className="ad-tip" role="tooltip">
                    <b>{d.label}</b>
                    {money(d.value)} · {d.count} order{d.count === 1 ? "" : "s"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <EmptyState icon="reports" title="No paid orders in the last 14 days" />
        )}
      </Card>
      <div className="ad-grid-3">
        <DonutCard title="Orders by status" slices={byStatus} unit="orders" />
        <DonutCard title="Payment method" slices={modes} unit="orders" />
        <DonutCard title="Sales by category" slices={byCategory} unit="value" />
      </div>
      <Card title="Best sellers" pad={false}>
        {best.length ? (
          <table className="ad-table">
            <thead>
              <tr>
                <th>Product</th>
                <th className="r">Units ordered</th>
                <th className="r">Order value</th>
              </tr>
            </thead>
            <tbody>
              {best.map((b) => (
                <tr key={b.name}>
                  <td>
                    <span className="ad-cell-product">
                      <Thumb src={products.find((p) => p.id === b.id)?.image} />
                      {b.name}
                    </span>
                  </td>
                  <td className="r">{b.units}</td>
                  <td className="r">{money(b.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState icon="products" title="No sales recorded yet" />
        )}
      </Card>
      <p className="ad-note">
        Figures come only from orders recorded in this store
        {orders.length >= 200 ? " (the latest 200)" : ""}; cancelled orders are
        excluded from best sellers and open value. Cash on delivery and manual
        orders count as revenue only once you record the cash as received.
      </p>
    </div>
  );
}

/* Donut colours: four categorical hues that stay distinct for every pairing, including
   for colour-blind readers (checked with the dataviz palette validator, all pairs). */
const SLICE = { blue: "#257de0", yellow: "#f2a600", magenta: "#ee7fac", green: "#008a17", other: "#b4aca2" };
type Slice = { key: string; label: string; value: number; color: string };

/** The share of an order's product value left after its coupon, spread evenly over the items. */
const afterCoupon = (o: Order) => (o.discount && o.subtotal ? 1 - o.discount / o.subtotal : 1);

/** Order value by product category: the top three get colours, the rest fold into Other. */
function salesByCategory(orders: Order[], products: Product[]): Slice[] {
  const totals = new Map<string, number>();
  for (const o of orders)
    for (const l of o.items) {
      const c = products.find((p) => p.id === l.productId)?.category || "Uncategorised";
      totals.set(c, (totals.get(c) || 0) + l.unitPrice * l.quantity * afterCoupon(o));
    }
  const ranked = [...totals].sort((a, b) => b[1] - a[1]);
  const colors = [SLICE.blue, SLICE.yellow, SLICE.green, SLICE.magenta];
  const top = ranked.length > 4 ? ranked.slice(0, 3) : ranked;
  const rest = ranked.slice(top.length).reduce((n, [, v]) => n + v, 0);
  return [
    ...top.map(([label, value], i) => ({ key: label, label, value, color: colors[i] })),
    ...(rest ? [{ key: "other", label: "Other categories", value: rest, color: SLICE.other }] : []),
  ];
}

function DonutCard({
  title,
  slices,
  unit,
}: {
  title: string;
  slices: Slice[];
  unit: "orders" | "value";
}) {
  const [table, setTable] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const shown = slices.filter((s) => s.value > 0);
  const total = shown.reduce((n, s) => n + s.value, 0);
  const fmt = (v: number) => (unit === "value" ? money(v) : String(v));
  const pct = (v: number) => (total ? Math.round((v / total) * 100) : 0) + "%";
  // Ring geometry: one stroked circle per slice, with a 2px gap between neighbours.
  const r = 52,
    width = 20,
    c = 2 * Math.PI * r,
    gap = shown.length > 1 ? 2 : 0;
  let offset = 0;
  const focus = shown.find((s) => s.key === active);
  return (
    <Card
      title={title}
      action={
        total > 0 && (
          <button className="ad-btn sm" onClick={() => setTable(!table)}>
            <Icon name={table ? "reports" : "list"} size={16} />
            {table ? "Chart" : "Table"}
          </button>
        )
      }
    >
      {!total ? (
        <EmptyState icon="reports" title={unit === "value" ? "No sales recorded yet" : "No orders yet"} />
      ) : table ? (
        <table className="ad-table compact">
          <thead>
            <tr>
              <th>{title.replace(/^.* by /, "").replace(/^\w/, (x) => x.toUpperCase())}</th>
              <th className="r">{unit === "value" ? "Value" : "Orders"}</th>
              <th className="r">Share</th>
            </tr>
          </thead>
          <tbody>
            {slices.map((s) => (
              <tr key={s.key}>
                <td>{s.label}</td>
                <td className="r">{fmt(s.value)}</td>
                <td className="r">{pct(s.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="ad-donut">
          <svg viewBox="0 0 140 140" role="img" aria-label={`${title}: ${shown.map((s) => `${s.label} ${fmt(s.value)}`).join(", ")}`}>
            <g transform="rotate(-90 70 70)">
              {shown.map((s) => {
                const len = (s.value / total) * c;
                const el = (
                  <circle
                    key={s.key}
                    cx="70"
                    cy="70"
                    r={r}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={active === s.key ? width + 4 : width}
                    strokeDasharray={`${Math.max(0.5, len - gap)} ${c}`}
                    strokeDashoffset={-offset}
                    className={active && active !== s.key ? "dim" : ""}
                    onMouseEnter={() => setActive(s.key)}
                    onMouseLeave={() => setActive(null)}
                  />
                );
                offset += len;
                return el;
              })}
            </g>
            <text x="70" y="66" textAnchor="middle" className="ad-donut-value">
              {focus ? pct(focus.value) : unit === "value" ? money(total).replace(/\.00$/, "") : total}
            </text>
            <text x="70" y="84" textAnchor="middle" className="ad-donut-label">
              {focus ? fmt(focus.value) : unit === "value" ? "total value" : "orders"}
            </text>
          </svg>
          <ul className="ad-legend">
            {slices.map((s) => (
              <li
                key={s.key}
                className={(active === s.key ? "on " : "") + (s.value ? "" : "zero")}
                tabIndex={s.value ? 0 : -1}
                onMouseEnter={() => s.value && setActive(s.key)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => s.value && setActive(s.key)}
                onBlur={() => setActive(null)}
              >
                <i style={{ background: s.color }} aria-hidden="true" />
                <span>{s.label}</span>
                <b>{fmt(s.value)}</b>
                <small>{pct(s.value)}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
