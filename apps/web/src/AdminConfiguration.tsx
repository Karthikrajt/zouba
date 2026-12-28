import React, { useEffect, useState } from "react";
import { MediaUploader } from "./admin/ui";
import { type Product, mediaPathRe, shrinkImage, uploadFile } from "./lib";
export type StoreContent = {
  storeName?: string;
  accentColor?: string;
  goldColor?: string;
  backgroundColor?: string;
  announcement?: string;
  heroTitle?: string;
  heroDescription?: string;
  heroButton?: string;
  /** Homepage model portrait: a photo, GIF or video. */
  heroImage?: string;
  /** Homepage "Offer zone" banner text; blank uses the biggest current discount. */
  offerTitle?: string;
  offerText?: string;
  /** Product id shown as Pick of the week; blank rotates through the featured pieces weekly. */
  pickOfWeek?: string;
  logo?: string;
  storyTitle?: string;
  storyBody?: string;
  storyImage?: string;
  /** Up to three model photos for the Shop page header. */
  shopModels?: string[];
  /** The "Bridal Edit" banner among the Shop page products. */
  bridalImage?: string;
  about?: AboutContent;
  businessAddress?: string;
  supportPhone?: string;
  instagram?: string;
  policies?: Record<string, { title: string; body: string[] }>;
};
export type AboutContent = {
  /** Kept separately so a blank field falls back to its own default text. */
  intro?: string;
  note?: string;
  image?: string;
  splitImage?: string;
  gallery?: string[];
  values?: { title: string; body: string }[];
};
export type StoreSettings = {
  id: number;
  whatsApp: string;
  supportEmail: string;
  shippingFee: number;
  freeShippingThreshold: number;
  acceptManualOrders: boolean;
  contentJson?: string;
};
export function contentOf(s: StoreSettings): StoreContent {
  try {
    const c = JSON.parse(s.contentJson || "{}");
    return c && typeof c === "object" && !Array.isArray(c) ? c : {};
  } catch {
    return {};
  }
}
export function textOf(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value : fallback;
}
/** A still image path (bundled or uploaded), or the fallback. */
export function assetOf(value: unknown, fallback: string) {
  return typeof value === "string" &&
    /^\/(?:assets\/[\w.-]+\.(?:png|webp|jpe?g|svg|gif)|uploads\/[a-f0-9]{32}\.(?:png|webp|jpg|gif))$/.test(value)
    ? value
    : fallback;
}
/** An image or video path (bundled or uploaded), or the fallback. */
export function mediaOf(value: unknown, fallback: string) {
  return typeof value === "string" && mediaPathRe.test(value) ? value : fallback;
}
/** A list of media paths, keeping only valid ones, or the fallback when none are set. */
export function mediaListOf(value: unknown, fallback: string[]) {
  const list = Array.isArray(value) ? value.filter((v) => typeof v === "string" && mediaPathRe.test(v)) : [];
  return list.length ? list : fallback;
}
/* Default About page text, also used as the starting values in Settings. */
export const aboutValueDefaults = [
  { title: "For every you", body: "Pieces for festive days, quiet everyday moments and every occasion in between." },
  {
    title: "Honest from the start",
    body: "Every listing shows its price and stock clearly. Details we haven't verified are marked as pending, never guessed.",
  },
  { title: "Shopping your way", body: "Add pieces to your bag online, or enquire on WhatsApp and talk to us directly." },
];
async function call<T>(
  path: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  const r = await fetch("/api" + path, {
    method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-Zouba-Request": "1" },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
  const b = await r.json().catch(() => ({}));
  if (!r.ok)
    throw Error(b.error || b.detail || `Request failed (${r.status}).`);
  return b;
}
const brandFields = [
  ["storeName", "Store name"],
  ["announcement", "Announcement bar"],
  ["logo", "Logo image path"],
] as const;
const colorFields = [
  ["accentColor", "Brand accent", "#710014"],
  ["goldColor", "Gold", "#C5A46D"],
  ["backgroundColor", "Background", "#FAF7F2"],
] as const;
const homeFields = [
  ["heroTitle", "Hero title", false],
  ["heroDescription", "Hero introduction", true],
  ["heroButton", "Shop button label", false],
  ["offerTitle", "Offer zone banner heading", false],
  ["offerText", "Offer zone banner text", false],
  ["storyTitle", "Brand story heading", false],
  ["storyBody", "Brand story text", true],
] as const;
const homeHints: Partial<Record<string, string>> = {
  offerTitle: "Blank shows the biggest current discount, e.g. “Up to 40% off”.",
  offerText: "The banner appears while any in-stock product has a sale price.",
};
const contactFields = [
  ["businessAddress", "Business address"],
  ["supportPhone", "Customer care phone"],
  ["instagram", "Instagram URL"],
] as const;
const contentKeys = [
  ...brandFields.map(([k]) => k),
  ...colorFields.map(([k]) => k),
  ...homeFields.map(([k]) => k),
  "pickOfWeek",
  ...contactFields.map(([k]) => k),
];
// "about" is edited in its own Settings section; the rest are plain text pages.
const policyKeys = [
  "contact",
  "shipping",
  "returns",
  "privacy",
  "terms",
  "faq",
  "care",
];
const policyNames: Record<string, string> = {
  about: "Our story",
  contact: "Contact us",
  shipping: "Shipping",
  returns: "Returns & refunds",
  privacy: "Privacy policy",
  terms: "Terms & conditions",
  faq: "FAQs",
  care: "Jewellery care",
};
const chevron = (
  <svg className="ad-i" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 6l6 6-6 6" />
  </svg>
);

function Section({
  id,
  title,
  intro,
  children,
}: {
  id?: string;
  title: string;
  intro?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="ad-card" id={id}>
      <header className="ad-card-head">
        <h2>{title}</h2>
      </header>
      <div className="ad-card-body">
        {intro && <p className="ad-section-intro">{intro}</p>}
        {children}
      </div>
    </section>
  );
}
function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="ad-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** Offers to store a light copy of large photos uploaded before copies were made for them. */
function SpeedUpPhotos() {
  const [heavy, setHeavy] = useState<string[]>([]);
  const [done, setDone] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let live = true;
    call<string[]>("/admin/uploads/heavy")
      .then((list) => live && setHeavy(list))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const run = async () => {
    const failed: string[] = [];
    for (const [i, src] of heavy.entries()) {
      setDone(i);
      try {
        const r = await fetch(src);
        if (!r.ok) throw Error();
        const blob = await r.blob();
        const jpeg = await shrinkImage(new File([blob], "photo", { type: blob.type }), 1200, 1200, 0.85, "image/jpeg");
        if (jpeg.type !== "image/jpeg") throw Error();
        await uploadFile(jpeg, undefined, src.slice(9, 41), "feed");
      } catch {
        failed.push(src);
      }
    }
    setDone(null);
    setHeavy(failed);
    setMessage(
      failed.length ? `${failed.length} could not be made lighter and will stay as they are.` : "Done. Your photos now load faster.",
    );
  };
  if (!heavy.length && !message) return null;
  return (
    <Section title="Speed up photos">
      <p className="ad-note" role="status">
        {done !== null
          ? `Working on photo ${done + 1} of ${heavy.length}. Keep this page open.`
          : message ||
            `${heavy.length} large ${heavy.length === 1 ? "photo slows" : "photos slow"} the store on phones. This adds a lighter copy of each; your originals are kept.`}
      </p>
      {heavy.length > 0 && !message && (
        <div>
          <button type="button" className="ad-btn" disabled={done !== null} onClick={run}>
            Speed up photos
          </button>
        </div>
      )}
    </Section>
  );
}

/** Chooses the homepage Pick of the week from the products on sale in the store. */
function PickOfWeekField({ saved }: { saved: string }) {
  const [value, setValue] = useState(saved);
  const [products, setProducts] = useState<Product[]>([]);
  useEffect(() => {
    let live = true;
    call<Product[]>("/admin/products")
      .then((list) => live && setProducts(list.filter((p) => p.active)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return (
    <Field label="Pick of the week" hint="Automatic shows a different featured piece each week.">
      <select name="pickOfWeek" value={value} onChange={(e) => setValue(e.target.value)}>
        <option value="">Automatic</option>
        {value && !products.some((p) => String(p.id) === value) && (
          <option value={value}>Current choice (#{value})</option>
        )}
        {products.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} ({p.sku})
          </option>
        ))}
      </select>
    </Field>
  );
}

export function StoreConfiguration({
  settings,
  onSave,
}: {
  settings: StoreSettings;
  onSave: (s: StoreSettings) => void;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const c = contentOf(settings);
  const str = (k: keyof StoreContent) =>
    typeof c[k] === "string" ? (c[k] as string) : "";
  const [colors, setColors] = useState<Record<string, string>>(() =>
    Object.fromEntries(colorFields.map(([k]) => [k, str(k)])),
  );
  const one = (v: unknown) => (typeof v === "string" && mediaPathRe.test(v) ? [v] : []);
  const [media, setMedia] = useState<Record<string, string[]>>(() => ({
    heroImage: one(c.heroImage),
    storyImage: one(c.storyImage),
    shopModels: mediaListOf(c.shopModels, []),
    bridalImage: one(c.bridalImage),
    aboutImage: one(c.about?.image),
    aboutSplitImage: one(c.about?.splitImage),
    aboutGallery: mediaListOf(c.about?.gallery, []),
  }));
  const setOne = (k: string) => (v: string[]) => setMedia((m) => ({ ...m, [k]: v }));
  const about = c.policies?.about;
  // Older saves kept the intro and note only in the page body.
  const aboutIntro = c.about?.intro ?? about?.body?.[0] ?? "";
  const aboutNote = c.about?.note ?? (about?.body || []).slice(1).join("\n");
  const values = aboutValueDefaults.map((d, i) => c.about?.values?.[i] || d);
  return (
    <form
      className="ad-settings"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const data = new FormData(e.currentTarget);
        const content: StoreContent = { ...c };
        for (const key of contentKeys)
          (content as Record<string, unknown>)[key] = String(
            data.get(key) || "",
          );
        content.heroImage = media.heroImage[0] || "";
        content.storyImage = media.storyImage[0] || "";
        content.shopModels = media.shopModels;
        content.bridalImage = media.bridalImage[0] || "";
        content.about = {
          intro: String(data.get("aboutIntro") || "").trim(),
          note: String(data.get("aboutNote") || "").trim(),
          image: media.aboutImage[0] || "",
          splitImage: media.aboutSplitImage[0] || "",
          gallery: media.aboutGallery,
          values: aboutValueDefaults.map((_, i) => ({
            title: String(data.get("aboutValueTitle" + i) || ""),
            body: String(data.get("aboutValueBody" + i) || ""),
          })),
        };
        // The intro and note live in content.about; the policy entry only carries the title.
        content.policies = {
          about: { title: String(data.get("aboutTitle") || ""), body: [] },
        };
        for (const k of policyKeys)
          content.policies[k] = {
            title: String(data.get(k + "Title") || ""),
            body: String(data.get(k + "Body") || "")
              .split("\n")
              .filter(Boolean),
          };
        try {
          const next = await call<StoreSettings>("/admin/settings", "PUT", {
            id: 1,
            whatsApp: String(data.get("whatsApp") || ""),
            supportEmail: String(data.get("supportEmail") || ""),
            shippingFee: Number(data.get("shippingFee")),
            freeShippingThreshold: Number(data.get("freeShippingThreshold")),
            acceptManualOrders: data.get("acceptManualOrders") === "on",
            contentJson: JSON.stringify(content),
          });
          onSave(next);
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <nav className="ad-settings-nav" aria-label="Settings sections">
        <a href="#/admin/settings" onClick={jump("set-brand")}>Brand</a>
        <a href="#/admin/settings" onClick={jump("set-home")}>Homepage</a>
        <a href="#/admin/settings" onClick={jump("set-about")}>About page</a>
        <a href="#/admin/settings" onClick={jump("set-contact")}>Contact</a>
        <a href="#/admin/settings" onClick={jump("set-orders")}>Shipping & orders</a>
        <a href="#/admin/settings" onClick={jump("set-policies")}>Policies & pages</a>
      </nav>
      <div className="ad-stack">
        <Section
          id="set-brand"
          title="Brand"
          intro="Blank fields fall back to the original ZOUBA defaults."
        >
          <div className="ad-fields-2">
            {brandFields.map(([key, label]) => (
              <Field
                key={key}
                label={label}
                hint={key === "logo" ? "e.g. /assets/logo.svg" : undefined}
              >
                <input name={key} maxLength={1000} defaultValue={str(key)} />
              </Field>
            ))}
          </div>
          <div className="ad-fields-2">
            {colorFields.map(([key, label, fallback]) => (
              <Field key={key} label={label} hint={`Default ${fallback}`}>
                <span className="ad-color">
                  <i
                    style={{
                      background: /^#[0-9a-f]{6}$/i.test(colors[key])
                        ? colors[key]
                        : fallback,
                    }}
                  />
                  <input
                    name={key}
                    maxLength={7}
                    placeholder={fallback}
                    className="ad-mono"
                    defaultValue={str(key)}
                    onChange={(e) =>
                      setColors({ ...colors, [key]: e.target.value })
                    }
                  />
                </span>
              </Field>
            ))}
          </div>
        </Section>
        <SpeedUpPhotos />
        <Section id="set-home" title="Homepage">
          <div className="ad-fields-2">
            {homeFields
              .filter(([, , long]) => !long)
              .map(([key, label]) => (
                <Field
                  key={key}
                  label={label}
                  hint={homeHints[key]}
                >
                  <input name={key} maxLength={1000} defaultValue={str(key)} />
                </Field>
              ))}
            <PickOfWeekField saved={str("pickOfWeek")} />
          </div>
          {homeFields
            .filter(([, , long]) => long)
            .map(([key, label]) => (
              <Field key={key} label={label}>
                <textarea
                  name={key}
                  rows={key === "storyBody" ? 6 : 3}
                  maxLength={key === "storyBody" ? 5000 : 1000}
                  defaultValue={str(key)}
                />
              </Field>
            ))}
          <div className="ad-fields-2">
            <div className="ad-field">
              <span>Hero model photo</span>
              <MediaUploader value={media.heroImage} onChange={setOne("heroImage")} max={1} label="Photo, GIF or video" />
              <small>The portrait beside the 3D jhumka. A video plays silently on loop.</small>
            </div>
            <div className="ad-field">
              <span>Brand story photo</span>
              <MediaUploader value={media.storyImage} onChange={setOne("storyImage")} max={1} label="Photo, GIF or video" />
              <small>Shown beside the brand story text.</small>
            </div>
          </div>
          <div className="ad-fields-2">
            <div className="ad-field">
              <span>Shop page model photos</span>
              <MediaUploader value={media.shopModels} onChange={setOne("shopModels")} max={3} kinds="image" label="Add model photos" />
              <small>Up to three photos for the Shop page header collage. Collection covers are set in Categories.</small>
            </div>
            <div className="ad-field">
              <span>Bridal Edit banner</span>
              <MediaUploader value={media.bridalImage} onChange={setOne("bridalImage")} max={1} label="Photo, GIF or video" />
              <small>The “Heirlooms in the making” banner among the Shop page products. Links to Bridal jewellery.</small>
            </div>
          </div>
        </Section>
        <Section
          id="set-about"
          title="About page"
          intro="Everything on the Our story page. Blank fields keep the current text and photos."
        >
          <Field label="Page title" hint="A second sentence is shown in italics, e.g. “A little elegance. Entirely you.”">
            <input name="aboutTitle" maxLength={150} defaultValue={about?.title || ""} />
          </Field>
          <Field label="Introduction">
            <textarea name="aboutIntro" rows={3} maxLength={2000} defaultValue={aboutIntro} />
          </Field>
          <div className="ad-fields-2">
            <div className="ad-field">
              <span>Header photo</span>
              <MediaUploader value={media.aboutImage} onChange={setOne("aboutImage")} max={1} label="Photo, GIF or video" />
            </div>
            <div className="ad-field">
              <span>Photo beside “What we believe”</span>
              <MediaUploader value={media.aboutSplitImage} onChange={setOne("aboutSplitImage")} max={1} label="Photo, GIF or video" />
            </div>
          </div>
          <p className="ad-section-intro">What we believe</p>
          {values.map((v, i) => (
            <div className="ad-fields-2" key={i}>
              <Field label={`Value ${i + 1} heading`}>
                <input name={"aboutValueTitle" + i} maxLength={80} defaultValue={v.title} />
              </Field>
              <Field label={`Value ${i + 1} text`}>
                <textarea name={"aboutValueBody" + i} rows={2} maxLength={400} defaultValue={v.body} />
              </Field>
            </div>
          ))}
          <div className="ad-field">
            <span>Photo strip</span>
            <MediaUploader value={media.aboutGallery} onChange={setOne("aboutGallery")} max={4} label="Add photos or videos" />
            <small>Four pieces look best.</small>
          </div>
          <Field label="Where we are today" hint="Optional. Each line becomes a paragraph.">
            <textarea name="aboutNote" rows={4} maxLength={3000} defaultValue={aboutNote} />
          </Field>
          <p className="ad-note">The quote in the middle of the page uses the brand story heading and text from Homepage.</p>
        </Section>
        <Section
          id="set-contact"
          title="Contact"
          intro="Shown on the contact page and used for customer enquiries."
        >
          <div className="ad-fields-2">
            <Field label="Support email">
              <input
                name="supportEmail"
                type="email"
                defaultValue={settings.supportEmail}
              />
            </Field>
            <Field label="WhatsApp number" hint="91 followed by 10 digits">
              <input
                name="whatsApp"
                inputMode="numeric"
                pattern="91[6-9][0-9]{9}"
                placeholder="919876543210"
                defaultValue={settings.whatsApp}
              />
            </Field>
            {contactFields.map(([key, label]) => (
              <Field
                key={key}
                label={label}
                hint={key === "instagram" ? "Full https:// link" : undefined}
              >
                <input
                  name={key}
                  maxLength={1000}
                  defaultValue={str(key)}
                  type={key === "instagram" ? "url" : "text"}
                />
              </Field>
            ))}
          </div>
        </Section>
        <Section id="set-orders" title="Shipping & orders">
          <div className="ad-fields-2">
            <Field label="Shipping fee (₹)">
              <input
                name="shippingFee"
                type="number"
                min="0"
                step="0.01"
                required
                defaultValue={settings.shippingFee}
              />
            </Field>
            <Field
              label="Free shipping from (₹)"
              hint="Orders at or above this subtotal ship free."
            >
              <input
                name="freeShippingThreshold"
                type="number"
                min="0"
                step="0.01"
                required
                defaultValue={settings.freeShippingThreshold}
              />
            </Field>
          </div>
          <label className="ad-toggle">
            <input
              name="acceptManualOrders"
              type="checkbox"
              role="switch"
              defaultChecked={settings.acceptManualOrders}
            />
            <span className="ad-switch" aria-hidden="true" />
            <span>
              <b>Accept unpaid manual order requests</b>
              <small>
                Customers can place an order without paying online; you
                confirm it from Orders. Keep off unless you're testing.
              </small>
            </span>
          </label>
        </Section>
        <Section
          id="set-policies"
          title="Policies & pages"
          intro="Enter approved text. Each line becomes a paragraph. Blank pages keep the draft defaults."
        >
          <div className="ad-policies">
            {policyKeys.map((k) => {
              const custom = !!c.policies?.[k]?.title;
              return (
                <details key={k}>
                  <summary>
                    {policyNames[k]}
                    <small>{custom ? "Customised" : "Default text"}</small>
                    {chevron}
                  </summary>
                  <div className="ad-policy-body">
                    <Field label="Page title">
                      <input
                        name={k + "Title"}
                        defaultValue={c.policies?.[k]?.title || ""}
                        maxLength={150}
                      />
                    </Field>
                    <Field label="Page text">
                      <textarea
                        name={k + "Body"}
                        rows={7}
                        defaultValue={c.policies?.[k]?.body?.join("\n") || ""}
                        maxLength={5000}
                      />
                    </Field>
                  </div>
                </details>
              );
            })}
          </div>
        </Section>
      </div>
      <div className="ad-savebar show">
        <span role={error ? "alert" : undefined} className={error ? "ad-inline-error" : ""}>
          {error || "Changes apply to the storefront as soon as you save."}
        </span>
        <button className="ad-btn primary" disabled={busy}>
          {busy ? "Saving…" : "Save settings"}
        </button>
      </div>
    </form>
  );
}
const jump = (id: string) => (e: React.MouseEvent) => {
  e.preventDefault();
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
};

type PaymentConfig = {
  enabled: boolean;
  codEnabled: boolean;
  mode: "test" | "live";
  testKeyId: string;
  liveKeyId: string;
  testKeySecretConfigured: boolean;
  testWebhookSecretConfigured: boolean;
  liveKeySecretConfigured: boolean;
  liveWebhookSecretConfigured: boolean;
  liveAllowed: boolean;
};
export function PaymentsConfiguration() {
  const [config, setConfig] = useState<PaymentConfig | null>(null),
    [message, setMessage] = useState<{ text: string; bad: boolean } | null>(
      null,
    ),
    [busy, setBusy] = useState(false),
    [audit, setAudit] = useState<
      { event: string; created_at?: string; createdAt?: string }[]
    >([]);
  const load = () =>
    Promise.all([
      call<PaymentConfig>("/admin/payments"),
      call<typeof audit>("/admin/payments/audit"),
    ])
      .then(([c, a]) => {
        setConfig(c);
        setAudit(a);
      })
      .catch((e) => setMessage({ text: e.message, bad: true }));
  useEffect(() => {
    void load();
  }, []);
  return (
    <div className="ad-stack">
      <div className="ad-banner info">
        <svg className="ad-i" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />
        </svg>
        <span>
          Secrets are encrypted on the server and never shown again. Leave a
          secret blank to keep the saved one.{" "}
          {config?.liveAllowed
            ? "Saving with Live selected and Razorpay switched on starts charging customers real money."
            : "Live payments are locked on this server."}
        </span>
      </div>
      {message && (
        <div className={"ad-banner " + (message.bad ? "bad" : "info")} role="status">
          <span>{message.text}</span>
        </div>
      )}
      {!config ? (
        !message && <div className="ad-spinner" aria-label="Loading" />
      ) : (
        <form
          className="ad-stack"
          key={JSON.stringify(config)}
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setMessage(null);
            const f = e.currentTarget;
            const d = new FormData(f);
            const body: Record<string, unknown> = {
              enabled: d.get("enabled") === "on",
              codEnabled: d.get("codEnabled") === "on",
              mode: d.get("mode"),
            };
            for (const mode of ["test", "live"])
              for (const field of ["KeyId", "KeySecret", "WebhookSecret"]) {
                const k = mode + field;
                body[k] = String(d.get(k) || "");
                body["clear" + k[0].toUpperCase() + k.slice(1)] =
                  d.get("clear" + k[0].toUpperCase() + k.slice(1)) === "on" ||
                  (mode === "live" && d.get("clearLiveAll") === "on");
              }
            // Catch a key pasted into the wrong side before anything is sent.
            const mistake = (() => {
              for (const mode of ["test", "live"] as const) {
                const id = String(body[mode + "KeyId"] || "").trim();
                if (id && !id.startsWith("rzp_" + mode + "_"))
                  return mode === "live"
                    ? "Live Key ID: only rzp_live_… keys go here. Leave the Live fields empty for now."
                    : "Test Key ID: only rzp_test_… keys go here.";
              }
              for (const [k, name] of [["KeySecret", "key secret"], ["WebhookSecret", "webhook signing secret"]])
                if (body["live" + k] && body["live" + k] === body["test" + k])
                  return `Live ${name} is the same as the test one. Leave the Live fields empty until you switch to live payments.`;
              return "";
            })();
            if (mistake) {
              setMessage({ text: mistake, bad: true });
              setBusy(false);
              return;
            }
            try {
              await call("/admin/payments", "PUT", body);
              f.reset();
              await load();
              setMessage({
                text: "Payment settings saved. No payment was collected.",
                bad: false,
              });
            } catch (e) {
              setMessage({ text: (e as Error).message, bad: true });
            } finally {
              setBusy(false);
            }
          }}
        >
          <Section id="pay-methods" title="How customers pay">
            <label className="ad-toggle">
              <input
                name="codEnabled"
                type="checkbox"
                role="switch"
                defaultChecked={config.codEnabled}
              />
              <span className="ad-switch" aria-hidden="true" />
              <span>
                <b>Cash on delivery</b>
                <small>Customers pay the courier when the order arrives.</small>
              </span>
            </label>
            <label className="ad-toggle" style={{ marginTop: 16 }}>
              <input
                name="enabled"
                type="checkbox"
                role="switch"
                defaultChecked={config.enabled}
              />
              <span className="ad-switch" aria-hidden="true" />
              <span>
                <b>Razorpay online checkout</b>
                <small>
                  UPI, cards, netbanking and wallets, as enabled in your{" "}
                  <a className="ad-link" href="https://razorpay.com/" target="_blank" rel="noreferrer">
                    Razorpay account ↗
                  </a>
                </small>
              </span>
            </label>
            <div style={{ marginTop: 20, maxWidth: 360 }}>
              <Field label="Razorpay environment">
                <select name="mode" defaultValue={config.mode}>
                  <option value="test">Test: simulated payments</option>
                  <option value="live" disabled={!config.liveAllowed}>
                    Live:{" "}
                    {config.liveAllowed
                      ? "real payments"
                      : "locked until deployment approval"}
                  </option>
                </select>
              </Field>
            </div>
          </Section>
          <div className="ad-grid-2 even">
            {(["test", "live"] as const).map((mode) => {
              // Until live payments are approved, the Live side can't be filled in (or autofilled).
              const locked = mode === "live" && !config.liveAllowed;
              const liveSaved =
                !!config.liveKeyId || config.liveKeySecretConfigured || config.liveWebhookSecretConfigured;
              return (
              <Section
                key={mode}
                id={"pay-" + mode}
                title={mode === "test" ? "Test credentials" : "Live credentials"}
              >
                {locked && (
                  <p className="ad-note" style={{ marginTop: 0 }}>
                    Locked: leave these empty while you use test mode. They open once{" "}
                    <code>ZOUBA_ALLOW_LIVE_PAYMENTS=true</code> is set on the server, and then take
                    only <code>rzp_live_…</code> keys and your live webhook's own secret.
                  </p>
                )}
                {mode === "live" && /^rzp_test_/.test(config.liveKeyId || "") && (
                  <p className="ad-inline-error" role="alert">
                    A test key is saved on the Live side. Tick “Clear the Live fields” below and save.
                  </p>
                )}
                {locked && liveSaved && (
                  <label className="ad-check-row" style={{ marginBottom: 12 }}>
                    <input name="clearLiveAll" type="checkbox" defaultChecked={/^rzp_test_/.test(config.liveKeyId || "")} />
                    Clear the Live fields (remove the saved live key ID and secrets)
                  </label>
                )}
                <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, opacity: locked ? 0.55 : 1 }}>
                <Field label="Key ID">
                  <input
                    name={mode + "KeyId"}
                    className="ad-mono"
                    defaultValue={config[mode === "test" ? "testKeyId" : "liveKeyId"]}
                    placeholder={"rzp_" + mode + "_…"}
                    autoComplete="off"
                    spellCheck={false}
                    pattern={"rzp_" + mode + "_[A-Za-z0-9]+"}
                    title={`Starts with rzp_${mode}_`}
                    data-1p-ignore=""
                    data-lpignore="true"
                  />
                </Field>
                {(["KeySecret", "WebhookSecret"] as const).map((field) => {
                  const k = mode + field;
                  const clearName = "clear" + k[0].toUpperCase() + k.slice(1);
                  const configured = config[(k + "Configured") as keyof PaymentConfig];
                  const label =
                    field === "KeySecret" ? "Key secret" : "Webhook signing secret";
                  return (
                    <div key={k} style={{ marginBottom: 16 }}>
                      <label className="ad-field" style={{ marginBottom: 0 }}>
                        <span className="ad-row between">
                          {label}
                          <span className={"ad-pill " + (configured ? "good" : "muted")}>
                            {configured ? "Saved" : "Not set"}
                          </span>
                        </span>
                        <input
                          type="password"
                          name={k}
                          autoComplete="new-password"
                          placeholder={configured ? "Leave blank to keep saved value" : "Enter secret"}
                          maxLength={512}
                          data-1p-ignore=""
                          data-lpignore="true"
                        />
                      </label>
                      {configured && (
                        <label className="ad-check-row">
                          <input name={clearName} type="checkbox" />
                          Remove the saved {label.toLowerCase()}
                        </label>
                      )}
                    </div>
                  );
                })}
                </fieldset>
              </Section>
              );
            })}
          </div>
          <Section id="pay-webhook" title="Webhook">
            <p>
              Endpoint path: <code>/api/payments/webhook</code>
            </p>
            <p className="ad-note">
              In Razorpay, subscribe to <code>payment.captured</code> using your
              deployed HTTPS URL and the matching signing secret, and turn on
              automatic capture.
            </p>
          </Section>
          <div className="ad-row" style={{ justifyContent: "flex-end" }}>
            <button
              type="button"
              className="ad-btn"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const r = await call<{ message: string }>(
                    "/admin/payments/test-connection",
                    "POST",
                    {},
                  );
                  setMessage({ text: r.message, bad: false });
                  await load();
                } catch (e) {
                  setMessage({ text: (e as Error).message, bad: true });
                } finally {
                  setBusy(false);
                }
              }}
            >
              Check saved credentials
            </button>
            <button className="ad-btn primary" disabled={busy}>
              {busy ? "Saving…" : "Save payment settings"}
            </button>
          </div>
        </form>
      )}
      <Section id="pay-audit" title="Change history">
        {audit.length ? (
          <ul className="ad-audit">
            {audit.map((a, i) => (
              <li key={i}>
                <time>
                  {new Date(a.created_at || a.createdAt || "").toLocaleString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </time>
                <span>{a.event}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ad-muted">No payment settings have been changed yet.</p>
        )}
      </Section>
    </div>
  );
}

type MarketingConfig = {
  pixelId: string;
  tokenConfigured: boolean;
  testEventCode: string;
  includeDemoInFeed: boolean;
  gaId: string;
};
/** Meta (Facebook/Instagram): product catalogue feed, Pixel and Conversions API. */
export function MarketingConfiguration() {
  const [config, setConfig] = useState<MarketingConfig | null>(null),
    [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null),
    [busy, setBusy] = useState(false),
    [copied, setCopied] = useState("");
  const feeds = ["xml", "csv"].map((format) => ({
    format: format.toUpperCase(),
    url: `${location.origin}/api/feeds/meta-catalog.${format}`,
  }));
  const load = () =>
    call<MarketingConfig>("/admin/marketing")
      .then(setConfig)
      .catch((e) => setMessage({ text: e.message, bad: true }));
  useEffect(() => {
    void load();
  }, []);
  return (
    <div className="ad-stack">
      {message && (
        <div className={"ad-banner " + (message.bad ? "bad" : "info")} role="status">
          <span>{message.text}</span>
        </div>
      )}
      <Section
        id="mk-feed"
        title="Product catalogue for Meta"
        intro="Your active products as a data feed. In Meta Commerce Manager, go to Catalogue → Data sources → Data feed, choose 'Scheduled feed' and paste one of these addresses. Both list the same products, so add only one."
      >
        {feeds.map(({ format, url }, i) => (
          <div className="ad-row" key={format} style={i ? { marginTop: 8 } : undefined}>
            <input className="ad-mono" readOnly value={url} aria-label={`${format} catalogue feed address`} style={{ flex: 1 }} />
            <button
              type="button"
              className="ad-btn"
              aria-label={`Copy the ${format} feed address`}
              onClick={() =>
                navigator.clipboard?.writeText(url).then(() => {
                  setCopied(format);
                  setTimeout(() => setCopied(""), 2000);
                })
              }
            >
              {copied === format ? "Copied" : `Copy ${format}`}
            </button>
            <a className="ad-btn ghost" href={url} target="_blank" rel="noreferrer" aria-label={`Open the ${format} feed`}>
              Open
            </a>
          </div>
        ))}
        <p className="ad-note">
          Prices are in INR and photos are sent as JPEG, as Meta requires. Products without a usable
          photo are left out. Demo products are left out unless you include them below.
        </p>
      </Section>
      {!config ? (
        !message && <div className="ad-spinner" aria-label="Loading" />
      ) : (
        <form
          className="ad-stack"
          key={JSON.stringify(config)}
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setMessage(null);
            const f = e.currentTarget;
            const d = new FormData(f);
            try {
              await call("/admin/marketing", "PUT", {
                pixelId: String(d.get("pixelId") || ""),
                accessToken: String(d.get("accessToken") || ""),
                clearToken: d.get("clearToken") === "on",
                testEventCode: String(d.get("testEventCode") || ""),
                includeDemoInFeed: d.get("includeDemoInFeed") === "on",
                gaId: String(d.get("gaId") || ""),
              });
              f.reset();
              await load();
              setMessage({ text: "Marketing settings saved.", bad: false });
            } catch (e) {
              setMessage({ text: (e as Error).message, bad: true });
            } finally {
              setBusy(false);
            }
          }}
        >
          <Section
            id="mk-pixel"
            title="Meta Pixel and Conversions API"
            intro="Find both in Meta Events Manager → your dataset (Pixel) → Settings. The Pixel runs in shoppers' browsers after they accept cookies; the Conversions API sends the same events from your server so ads still measure when browsers block the Pixel."
          >
            <div className="ad-fields-2">
              <Field label="Pixel (dataset) ID" hint="Digits only, e.g. 1234567890123456. Leave blank to turn the Pixel off.">
                <input name="pixelId" inputMode="numeric" defaultValue={config.pixelId} className="ad-mono" />
              </Field>
              <Field
                label="Conversions API access token"
                hint={config.tokenConfigured ? "Saved. Leave blank to keep it." : "Events Manager → Settings → Generate access token"}
              >
                <input name="accessToken" type="password" autoComplete="off" placeholder={config.tokenConfigured ? "••••••••" : ""} />
              </Field>
              <Field
                label="Test event code (optional)"
                hint="While set, events only appear under Events Manager → Test events. Clear it before running ads."
              >
                <input name="testEventCode" defaultValue={config.testEventCode} className="ad-mono" />
              </Field>
            </div>
            {config.tokenConfigured && (
              <label className="ad-toggle">
                <input name="clearToken" type="checkbox" role="switch" />
                <span className="ad-switch" aria-hidden="true" />
                <span>
                  <b>Remove the saved access token</b>
                </span>
              </label>
            )}
            <label className="ad-toggle" style={{ marginTop: 16 }}>
              <input name="includeDemoInFeed" type="checkbox" role="switch" defaultChecked={config.includeDemoInFeed} />
              <span className="ad-switch" aria-hidden="true" />
              <span>
                <b>Include demo products in the catalogue</b>
                <small>Keep off for real ads: demo products use stock photos of jewellery you don't sell.</small>
              </span>
            </label>
          </Section>
          <Section
            id="mk-ga"
            title="Google Analytics"
            intro="See visitors, popular pages and sales in Google Analytics 4. In Google Analytics, go to Admin → Data streams → your web stream and copy the Measurement ID. It loads only for shoppers who accept cookies, and Studio pages are never measured."
          >
            <div className="ad-fields-2">
              <Field label="Measurement ID" hint="Starts with G-, e.g. G-AB12CD34EF. Leave blank to turn Google Analytics off.">
                <input name="gaId" defaultValue={config.gaId} className="ad-mono" placeholder="G-" autoCapitalize="characters" />
              </Field>
            </div>
            <p className="ad-note">
              Page views, product views, add to bag, checkout and purchases (with order number and value in INR) are sent.
            </p>
          </Section>
          <div className="ad-row end">
            <button
              type="button"
              className="ad-btn"
              disabled={busy || !config.pixelId || !config.tokenConfigured}
              onClick={async () => {
                setBusy(true);
                setMessage(null);
                try {
                  const r = await call<{ message: string }>("/admin/marketing/test", "POST", { url: location.origin });
                  setMessage({ text: r.message, bad: false });
                } catch (e) {
                  setMessage({ text: (e as Error).message, bad: true });
                } finally {
                  setBusy(false);
                }
              }}
            >
              Send test event
            </button>
            <button className="ad-btn primary" disabled={busy}>
              {busy ? "Saving…" : "Save marketing settings"}
            </button>
          </div>
          <p className="ad-note">
            Shoppers see a cookie choice the first time once a Pixel ID is saved. Nothing is sent to Meta
            for shoppers who decline. Purchases are reported with hashed email and phone numbers only.
          </p>
        </form>
      )}
    </div>
  );
}
