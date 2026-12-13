import React, { useState } from "react";
import {
  type Category,
  type Product,
  api,
  imagePathRe,
  isVideo,
  mediaPathRe,
  money,
  send,
} from "../lib";
import type { AdminData } from "./Admin";
import {
  Card,
  Dialog,
  EmptyState,
  Icon,
  LOW_STOCK,
  MediaUploader,
  StockPill,
  Thumb,
  Toggle,
} from "./ui";

const blank: Product = {
  id: 0,
  sku: "",
  name: "",
  category: "",
  price: 0,
  salePrice: null,
  stock: 0,
  image: "",
  gallery: "",
  description: "",
  material: "",
  dimensions: "",
  care: "",
  active: false,
  isDemo: false,
  popularity: 0,
};
/** The next free SKU for a prefix, e.g. EAR-004 after EAR-003. */
export function nextSku(prefix: string, products: Product[]) {
  const re = new RegExp("^" + prefix + "-(\\d+)$", "i");
  const top = Math.max(0, ...products.map((p) => Number(re.exec(p.sku)?.[1] || 0)));
  return `${prefix}-${String(top + 1).padStart(3, "0")}`;
}
const categoriesOf = (products: Product[]) =>
  [...new Set(products.map((p) => p.category))].sort();
const readView = () => {
  try {
    return localStorage.getItem("zouba-admin-view") === "grid" ? "grid" : "table";
  } catch {
    return "table";
  }
};

function Price({ p }: { p: Product }) {
  return p.salePrice != null ? (
    <span className="ad-price">
      <b>{money(p.salePrice)}</b>
      <s>{money(p.price)}</s>
    </span>
  ) : (
    <span className="ad-price">
      <b>{money(p.price)}</b>
    </span>
  );
}
function Visibility({ p }: { p: Product }) {
  return (
    <span className="ad-pills">
      <span className={"ad-pill " + (p.active ? "good" : "muted")}>
        {p.active ? "Active" : "Archived"}
      </span>
      {p.isDemo && <span className="ad-pill outline">Demo</span>}
    </span>
  );
}

export function ProductsList({
  data,
  initialCategory,
  initialStatus,
}: {
  data: AdminData;
  initialCategory: string;
  initialStatus: string;
}) {
  const { products } = data;
  const [q, setQ] = useState("");
  const [category, setCategory] = useState(initialCategory);
  const [status, setStatus] = useState(initialStatus);
  const [view, setView] = useState<"table" | "grid">(readView);
  const term = q.trim().toLowerCase();
  const shown = products.filter(
    (p) =>
      (!term || (p.name + " " + p.sku).toLowerCase().includes(term)) &&
      (!category || p.category === category) &&
      (status === "all" ||
        (status === "active" && p.active) ||
        (status === "archived" && !p.active) ||
        (status === "demo" && p.isDemo)),
  );
  const pickView = (v: "table" | "grid") => {
    setView(v);
    try {
      localStorage.setItem("zouba-admin-view", v);
    } catch {}
  };
  return (
    <Card pad={false}>
      <div className="ad-toolbar">
        <label className="ad-input-icon grow">
          <Icon name="search" size={16} />
          <input
            type="search"
            placeholder="Search by name or SKU"
            aria-label="Search products"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <select
          className="ad-select"
          aria-label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">All categories</option>
          {categoriesOf(products).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <div className="ad-seg" role="group" aria-label="Status">
          {(["all", "active", "archived", "demo"] as const).map((s) => (
            <button
              key={s}
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
            >
              {s[0].toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
        <div className="ad-seg icons" role="group" aria-label="Layout">
          <button
            aria-pressed={view === "table"}
            aria-label="Table view"
            onClick={() => pickView("table")}
          >
            <Icon name="list" size={16} />
          </button>
          <button
            aria-pressed={view === "grid"}
            aria-label="Grid view"
            onClick={() => pickView("grid")}
          >
            <Icon name="grid" size={16} />
          </button>
        </div>
      </div>
      <p className="ad-result-count">
        {shown.length} of {products.length} products
      </p>
      {!shown.length ? (
        <EmptyState icon="products" title="No products match">
          <p>Try another search, category or status.</p>
        </EmptyState>
      ) : view === "grid" ? (
        <div className="ad-product-grid">
          {shown.map((p) => (
            <a
              className="ad-product-card"
              key={p.id}
              href={"#/admin/products/" + p.id}
            >
              <span className="ad-product-img">
                <img src={p.image} alt="" loading="lazy" />
                <Visibility p={p} />
              </span>
              <span className="ad-product-info">
                <small>{p.category}</small>
                <b>{p.name}</b>
                <span className="ad-row between">
                  <Price p={p} />
                  <StockPill p={p} />
                </span>
              </span>
            </a>
          ))}
        </div>
      ) : (
        <div className="ad-table-wrap">
          <table className="ad-table rows-link">
            <thead>
              <tr>
                <th>Product</th>
                <th>SKU</th>
                <th>Price</th>
                <th>Inventory</th>
                <th>Status</th>
                <th>
                  <span className="ad-sr">Edit</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr
                  key={p.id}
                  onClick={() => (location.hash = "/admin/products/" + p.id)}
                >
                  <td data-label="Product">
                    <span className="ad-cell-product">
                      <Thumb src={p.image} size={44} />
                      <span>
                        <a className="ad-strong" href={"#/admin/products/" + p.id}>
                          {p.name}
                        </a>
                        <small className="ad-sub">{p.category}</small>
                      </span>
                    </span>
                  </td>
                  <td data-label="SKU" className="ad-mono">
                    {p.sku}
                  </td>
                  <td data-label="Price">
                    <Price p={p} />
                  </td>
                  <td data-label="Inventory">
                    <StockPill p={p} />
                  </td>
                  <td data-label="Status">
                    <Visibility p={p} />
                  </td>
                  <td className="r">
                    <span className="ad-icon-btn" aria-hidden="true">
                      <Icon name="chevron" size={16} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

type Errors = Partial<Record<keyof Product, string>>;
function validate(p: Product, products: Product[], categories: Category[]): Errors {
  const e: Errors = {};
  if (!p.name.trim()) e.name = "Enter a product name.";
  else if (p.name.length > 150) e.name = "Keep the name under 150 characters.";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(p.sku))
    e.sku = "Use letters, numbers, hyphens or underscores (up to 64).";
  else if (products.some((x) => x.id !== p.id && x.sku === p.sku))
    e.sku = "Another product already uses this SKU.";
  if (!categories.some((c) => c.name === p.category)) e.category = "Choose a category.";
  if (!(p.price > 0) || p.price > 1000000)
    e.price = "Enter a price between ₹0.01 and ₹10,00,000.";
  if (p.salePrice != null && !(p.salePrice > 0 && p.salePrice < p.price))
    e.salePrice = "A sale price must be lower than the regular price.";
  if (!Number.isInteger(p.stock) || p.stock < 0 || p.stock > 100000)
    e.stock = "Enter a whole number from 0 to 100,000.";
  if (!p.image) e.image = "Add at least one photo. The first photo is the main image.";
  else if (!imagePathRe.test(p.image))
    e.image = "The main (first) item must be a photo, not a video.";
  const gallery = String(p.gallery || "").split("|").filter(Boolean);
  if (gallery.some((v) => !mediaPathRe.test(v.trim())))
    e.gallery = "One of the extra files has an unsupported path.";
  else if (gallery.length > 20) e.gallery = "Use at most 20 extra photos and videos.";
  if (p.description.length > 10000)
    e.description = "Keep the description under 10,000 characters.";
  return e;
}

export function ProductEditor({
  id,
  data,
  initialCategory = "",
}: {
  id: string;
  data: AdminData;
  initialCategory?: string;
}) {
  const { products, categories, reload, notify } = data;
  const isNew = id === "new";
  const startCategory = categories.find((c) => c.name === initialCategory);
  const original = isNew
    ? {
        ...blank,
        category: startCategory?.name || "",
        sku: startCategory ? nextSku(startCategory.prefix, products) : "",
      }
    : products.find((p) => p.id === Number(id));
  const [form, setForm] = useState<Product | null>(
    original ? { ...original, gallery: original.gallery || "" } : null,
  );
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  // The SKU follows the category until the admin types their own.
  const [autoSku, setAutoSku] = useState(isNew ? original?.sku || "" : null);
  if (!original || !form)
    return (
      <EmptyState icon="products" title="Product not found">
        <a className="ad-btn" href="#/admin/products">
          Back to products
        </a>
      </EmptyState>
    );
  const dirty =
    JSON.stringify(form) !==
    JSON.stringify({ ...original, gallery: original.gallery || "" });
  const set = <K extends keyof Product>(k: K, v: Product[K]) => {
    setForm({ ...form, [k]: v });
    if (errors[k]) setErrors({ ...errors, [k]: undefined });
  };
  const gallery = String(form.gallery || "")
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
  const media = [form.image, ...gallery].filter(Boolean);
  const chooseCategory = (name: string, list = categories) => {
    const c = list.find((x) => x.name === name);
    const next = { ...form, category: name };
    if (c && autoSku !== null && form.sku === autoSku) {
      next.sku = nextSku(c.prefix, products);
      setAutoSku(next.sku);
    }
    setForm(next);
    setErrors({ ...errors, category: undefined, sku: undefined });
  };
  const discount =
    form.salePrice != null && form.price > 0 && form.salePrice < form.price
      ? Math.round((1 - form.salePrice / form.price) * 100)
      : 0;
  const field = (
    k: keyof Product,
    label: string,
    input: React.ReactNode,
    hint?: string,
  ) => (
    <label className={"ad-field" + (errors[k] ? " invalid" : "")}>
      <span>{label}</span>
      {input}
      {errors[k] ? (
        <small className="ad-error" id={"err-" + k}>
          {errors[k]}
        </small>
      ) : (
        hint && <small>{hint}</small>
      )}
    </label>
  );
  const text = (k: "name" | "sku" | "material" | "dimensions", extra = {}) => (
    <input
      value={form[k] || ""}
      aria-invalid={!!errors[k]}
      aria-describedby={errors[k] ? "err-" + k : undefined}
      onChange={(e) => set(k, e.target.value)}
      {...extra}
    />
  );
  return (
    <form
      className="ad-stack ad-editor"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const clean = {
          ...form,
          name: form.name.trim(),
          sku: form.sku.trim(),
          category: form.category.trim(),
          gallery: gallery.join("|"),
        };
        const errs = validate(clean, products, categories);
        setErrors(errs);
        if (Object.keys(errs).length) {
          notify("Some fields need fixing before you can save.", "bad");
          return;
        }
        setBusy(true);
        try {
          await api(
            "/admin/products" + (isNew ? "" : "/" + form.id),
            send(isNew ? "POST" : "PUT", clean),
          );
          notify(isNew ? `${clean.name} added.` : `${clean.name} saved.`);
          reload();
          location.hash = "/admin/products";
        } catch (err) {
          notify((err as Error).message, "bad");
        } finally {
          setBusy(false);
        }
      }}
    >
      <a className="ad-back" href="#/admin/products">
        <Icon name="back" size={16} /> Products
      </a>
      <div className="ad-heading">
        <div>
          <h1 className="ad-title-row">
            {isNew ? "New product" : original.name}
            {!isNew && <Visibility p={original} />}
          </h1>
          <p>
            {isNew
              ? "New products start archived, so you can check them before they go live."
              : `${original.sku} · ${original.category}`}
          </p>
        </div>
        {!isNew && original.active && (
          <a
            className="ad-btn ghost"
            href={"#/product/" + original.id}
            target="_blank"
            rel="noreferrer"
          >
            <Icon name="external" size={16} /> View in store
          </a>
        )}
      </div>
      <div className="ad-editor-grid">
        <div className="ad-stack">
          <Card title="Details">
            {field("name", "Product name", text("name", { maxLength: 150 }))}
            <div className="ad-fields-2">
              {field(
                "category",
                "Category",
                <select
                  value={form.category}
                  aria-invalid={!!errors.category}
                  onChange={(e) =>
                    e.target.value === "__new"
                      ? setCreating(true)
                      : chooseCategory(e.target.value)
                  }
                >
                  <option value="" disabled>
                    Choose a category
                  </option>
                  {categories.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                  <option value="__new">+ New category…</option>
                </select>,
              )}
              {field(
                "sku",
                "SKU",
                text("sku", {
                  maxLength: 64,
                  className: "ad-mono",
                  placeholder: "Choose a category first",
                }),
                autoSku !== null && form.sku === autoSku && form.sku
                  ? "Generated from the category. You can change it."
                  : "Your unique stock code.",
              )}
            </div>
            {field(
              "description",
              "Description",
              <textarea
                rows={5}
                value={form.description}
                onChange={(e) => set("description", e.target.value)}
              />,
            )}
          </Card>
          <Card title="Pricing">
            <div className="ad-fields-2">
              {field(
                "price",
                "Regular price (₹)",
                <input
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  value={form.price || ""}
                  aria-invalid={!!errors.price}
                  onChange={(e) => set("price", Number(e.target.value))}
                />,
              )}
              {field(
                "salePrice",
                "Sale price (₹)",
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  placeholder="No sale"
                  value={form.salePrice ?? ""}
                  aria-invalid={!!errors.salePrice}
                  onChange={(e) =>
                    set(
                      "salePrice",
                      e.target.value === "" ? null : Number(e.target.value),
                    )
                  }
                />,
                discount
                  ? `Customers see ${discount}% off.`
                  : "Leave empty when the product isn't on sale.",
              )}
            </div>
          </Card>
          <Card title="Specifications">
            <div className="ad-fields-2">
              {field(
                "material",
                "Material",
                text("material", { placeholder: "e.g. Gold-plated brass" }),
              )}
              {field(
                "dimensions",
                "Dimensions",
                text("dimensions", { placeholder: "e.g. 5 cm drop" }),
              )}
            </div>
            {field(
              "care",
              "Care instructions",
              <textarea
                rows={3}
                value={form.care}
                onChange={(e) => set("care", e.target.value)}
              />,
            )}
          </Card>
        </div>
        <div className="ad-stack">
          <Card title="Visibility">
            <Toggle
              checked={form.active}
              onChange={(v) => set("active", v)}
              label="Show in storefront"
              hint={
                form.active
                  ? "Customers can find and buy this product."
                  : "Archived: hidden from customers."
              }
            />
            <Toggle
              checked={form.isDemo}
              onChange={(v) => set("isDemo", v)}
              label="Demonstration product"
              hint="Labelled Demo in the store. Turn off for real stock."
            />
          </Card>
          <Card title="Inventory">
            {field(
              "stock",
              "Units in stock",
              <input
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={Number.isNaN(form.stock) ? "" : form.stock}
                aria-invalid={!!errors.stock}
                onChange={(e) => set("stock", Number(e.target.value))}
              />,
              form.stock === 0
                ? "Shown as sold out."
                : form.stock <= LOW_STOCK
                  ? "Low stock: flagged on your overview."
                  : undefined,
            )}
          </Card>
          <Card title="Photos & videos">
            <MediaUploader
              value={media}
              max={21}
              mainLabel="Main"
              catalogCopy
              onChange={(paths) => {
                setForm({ ...form, image: paths[0] || "", gallery: paths.slice(1).join("|") });
                setErrors({ ...errors, image: undefined, gallery: undefined });
              }}
            />
            {(errors.image || errors.gallery) && (
              <p className="ad-inline-error" role="alert">
                {errors.image || errors.gallery}
              </p>
            )}
            {media[0] && isVideo(media[0]) && !errors.image && (
              <p className="ad-note">Move a photo to the first place: it's the main image on cards.</p>
            )}
          </Card>
        </div>
      </div>
      <div className={"ad-savebar" + (dirty || isNew ? " show" : "")}>
        <span>{dirty ? "You have unsaved changes" : "No changes yet"}</span>
        <a className="ad-btn" href="#/admin/products">
          Cancel
        </a>
        <button className="ad-btn primary" disabled={busy || !dirty}>
          {busy ? "Saving…" : isNew ? "Add product" : "Save changes"}
        </button>
      </div>
      {creating && (
        <CategoryDialog
          data={data}
          onClose={() => setCreating(false)}
          onSaved={(c, list) => {
            setCreating(false);
            chooseCategory(c.name, list);
          }}
        />
      )}
    </form>
  );
}

/** Create a category, or edit one when `editing` is given (name, SKU prefix and cover). */
export function CategoryDialog({
  data,
  editing,
  onClose,
  onSaved,
}: {
  data: AdminData;
  editing?: Category;
  onClose: () => void;
  onSaved: (c: Category, all: Category[]) => void;
}) {
  const [name, setName] = useState(editing?.name || "");
  const [prefix, setPrefix] = useState(editing?.prefix || "");
  const [cover, setCover] = useState<string[]>(editing?.image ? [editing.image] : []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={editing ? `Edit ${editing.name}` : "New category"} onClose={onClose}>
      <form
        className="ad-stack"
        onSubmit={async (e) => {
          // The category dialog can sit inside the product form; keep its submit separate.
          e.preventDefault();
          e.stopPropagation();
          setBusy(true);
          setError("");
          try {
            const body = { prefix: prefix.trim() || undefined, image: cover[0] || "" };
            if (editing)
              await api("/admin/categories", send("PUT", { from: editing.name, to: name.trim(), ...body }));
            else await api("/admin/categories", send("POST", { name: name.trim(), ...body }));
            const all = await data.reloadCategories();
            const saved = all.find((c) => c.name === name.trim());
            data.notify(editing ? `${name.trim()} updated.` : `Category ${name.trim()} created.`);
            if (saved) onSaved(saved, all);
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="ad-field">
          <span>Category name</span>
          <input value={name} maxLength={100} required onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="ad-field">
          <span>SKU prefix</span>
          <input
            className="ad-mono"
            value={prefix}
            maxLength={6}
            placeholder={editing ? "" : "Automatic, e.g. ANK"}
            onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
          />
          <small>New products in this category get SKUs like {(prefix || "ABC") + "-001"}.</small>
        </label>
        <div className="ad-field">
          <span>Cover photo (optional)</span>
          <MediaUploader value={cover} onChange={setCover} max={1} kinds="image" label="Add a cover photo" />
        </div>
        {error && (
          <p className="ad-inline-error" role="alert">
            {error}
          </p>
        )}
        <div className="ad-row end">
          <button type="button" className="ad-btn" onClick={onClose}>
            Cancel
          </button>
          <button className="ad-btn primary" disabled={busy || !name.trim()}>
            {busy ? "Saving…" : editing ? "Save category" : "Create category"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function Inventory({ data }: { data: AdminData }) {
  const { products, reload, notify } = data;
  const [edits, setEdits] = useState<Record<number, number>>({});
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const active = products.filter((p) => p.active);
  const out = active.filter((p) => p.stock === 0).length;
  const low = active.filter((p) => p.stock > 0 && p.stock <= LOW_STOCK).length;
  const units = active.reduce((n, p) => n + p.stock, 0);
  const term = q.trim().toLowerCase();
  const shown = [...products]
    .filter(
      (p) =>
        (filter === "all" ||
          (filter === "low" && p.stock > 0 && p.stock <= LOW_STOCK) ||
          (filter === "out" && p.stock === 0)) &&
        (!term || (p.name + " " + p.sku).toLowerCase().includes(term)),
    )
    .sort((a, b) => Number(b.active) - Number(a.active) || a.stock - b.stock);
  const changed = Object.entries(edits).filter(
    ([id, v]) => products.find((p) => p.id === Number(id))?.stock !== v,
  );
  const invalid = changed.some(
    ([, v]) => !Number.isInteger(v) || v < 0 || v > 100000,
  );
  const save = async () => {
    setBusy(true);
    let saved = 0;
    try {
      for (const [id, stock] of changed) {
        const p = products.find((x) => x.id === Number(id))!;
        await api("/admin/products/" + p.id, send("PUT", { ...p, stock }));
        saved++;
      }
      notify(`Stock updated for ${saved} product${saved === 1 ? "" : "s"}.`);
      setEdits({});
    } catch (e) {
      notify(
        (saved ? `${saved} saved, then: ` : "") + (e as Error).message,
        "bad",
      );
    } finally {
      setBusy(false);
      reload();
    }
  };
  return (
    <div className="ad-stack">
      <div className="ad-kpis">
        {(
          [
            ["Units in stock", units, "Across active products", ""],
            ["Running low", low, `${LOW_STOCK} or fewer left`, low ? "warn" : ""],
            ["Out of stock", out, "Shown as sold out", out ? "bad" : ""],
            ["Archived", products.length - active.length, "Hidden from the store", ""],
          ] as const
        ).map(([label, value, note, tone]) => (
          <article className={"ad-kpi plain " + tone} key={label}>
            <small>{label}</small>
            <strong>{value}</strong>
            <span>{note}</span>
          </article>
        ))}
      </div>
      <Card pad={false}>
        <div className="ad-toolbar">
          <div className="ad-seg" role="group" aria-label="Stock filter">
            {(
              [
                ["all", "All"],
                ["low", "Low"],
                ["out", "Out of stock"],
              ] as const
            ).map(([k, l]) => (
              <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>
                {l}
              </button>
            ))}
          </div>
          <label className="ad-input-icon grow">
            <Icon name="search" size={16} />
            <input
              type="search"
              placeholder="Search by name or SKU"
              aria-label="Search inventory"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <button
            className="ad-btn primary"
            disabled={!changed.length || invalid || busy}
            onClick={save}
          >
            {busy
              ? "Saving…"
              : changed.length
                ? `Save ${changed.length} change${changed.length === 1 ? "" : "s"}`
                : "Save changes"}
          </button>
        </div>
        {shown.length ? (
          <div className="ad-table-wrap">
            <table className="ad-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>SKU</th>
                  <th>Status</th>
                  <th>Stock level</th>
                  <th className="r">Units</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => {
                  const v = edits[p.id] ?? p.stock;
                  const bad = !Number.isInteger(v) || v < 0 || v > 100000;
                  return (
                    <tr key={p.id} className={v !== p.stock ? "edited" : ""}>
                      <td data-label="Product">
                        <span className="ad-cell-product">
                          <Thumb src={p.image} />
                          <a className="ad-strong" href={"#/admin/products/" + p.id}>
                            {p.name}
                          </a>
                        </span>
                      </td>
                      <td data-label="SKU" className="ad-mono">
                        {p.sku}
                      </td>
                      <td data-label="Status">
                        <Visibility p={p} />
                      </td>
                      <td data-label="Level">
                        <StockPill p={{ ...p, stock: bad ? p.stock : v }} />
                      </td>
                      <td className="r" data-label="Units">
                        <span className={"ad-stepper" + (bad ? " invalid" : "")}>
                          <button
                            type="button"
                            aria-label={`One fewer ${p.name}`}
                            disabled={v <= 0}
                            onClick={() => setEdits({ ...edits, [p.id]: v - 1 })}
                          >
                            <Icon name="minus" size={14} />
                          </button>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            aria-label={`Units of ${p.name}`}
                            value={Number.isNaN(v) ? "" : v}
                            onChange={(e) =>
                              setEdits({ ...edits, [p.id]: Number(e.target.value) })
                            }
                          />
                          <button
                            type="button"
                            aria-label={`One more ${p.name}`}
                            onClick={() => setEdits({ ...edits, [p.id]: v + 1 })}
                          >
                            <Icon name="plus" size={14} />
                          </button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon="inventory" title="Nothing here">
            <p>No products match this filter.</p>
          </EmptyState>
        )}
      </Card>
    </div>
  );
}

export function Categories({ data }: { data: AdminData }) {
  const { products, categories, reload, notify } = data;
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  const [removing, setRemoving] = useState<Category | null>(null);
  const [busy, setBusy] = useState(false);
  const cats = categories.map((c) => {
    const list = products.filter((p) => p.category === c.name);
    return {
      ...c,
      active: list.filter((p) => p.active).length,
      cover: c.image || (list.find((p) => p.active) || list[0])?.image || "",
    };
  });
  return (
    <>
      <div className="ad-cat-grid">
        <article className="ad-cat add">
          <span className="ad-empty-icon">
            <Icon name="plus" size={22} />
          </span>
          <h3>New category</h3>
          <p>Create it here first, then add products to it. It appears in the store once it has an active product.</p>
          <button className="ad-btn primary sm" onClick={() => setEditing("new")}>
            <Icon name="plus" size={14} /> New category
          </button>
        </article>
        {cats.map((c) => (
          <article className="ad-cat" key={c.name}>
            {c.cover ? (
              <Thumb src={c.cover} size={400} />
            ) : (
              <span className="ad-cat-blank" aria-hidden="true">
                <Icon name="categories" size={28} />
              </span>
            )}
            <div className="ad-cat-body">
              <h3>
                {c.name} <span className="ad-mono ad-muted">{c.prefix}</span>
              </h3>
              <p>
                {c.products} product{c.products === 1 ? "" : "s"} · {c.active} active
              </p>
              <div className="ad-row wrap">
                <a
                  className="ad-btn primary sm"
                  href={"#/admin/products/new?category=" + encodeURIComponent(c.name)}
                >
                  <Icon name="plus" size={14} /> Add product
                </a>
                <a
                  className="ad-btn sm"
                  href={"#/admin/products?category=" + encodeURIComponent(c.name)}
                >
                  View products
                </a>
                <button className="ad-btn sm ghost" onClick={() => setEditing(c)}>
                  <Icon name="edit" size={14} /> Edit
                </button>
                {c.products === 0 && (
                  <button
                    className="ad-btn sm ghost"
                    aria-label={`Delete ${c.name}`}
                    onClick={() => setRemoving(c)}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
      {editing && (
        <CategoryDialog
          data={data}
          editing={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
      {removing && (
        <Dialog title={`Delete ${removing.name}?`} onClose={() => setRemoving(null)}>
          <p>No products use this category, so nothing else changes.</p>
          <div className="ad-row end">
            <button className="ad-btn" onClick={() => setRemoving(null)}>
              Keep it
            </button>
            <button
              className="ad-btn danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api("/admin/categories/" + encodeURIComponent(removing.name), {
                    method: "DELETE",
                  });
                  notify(`${removing.name} deleted.`);
                  setRemoving(null);
                  reload();
                } catch (err) {
                  notify((err as Error).message, "bad");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Deleting…" : "Delete category"}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
