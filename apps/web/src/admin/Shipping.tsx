import { useEffect, useState } from "react";
import { type Order, api, send, trackingUrl } from "../lib";
import type { AdminData, Notify } from "./Admin";
import { Card, Dialog, Icon, Toggle, dateTime, shortId } from "./ui";

type ShippingConfig = {
  enabled: boolean;
  mode: "test" | "live";
  pickupLocation: string;
  gstin: string;
  hsn: string;
  weight: number;
  length: number;
  width: number;
  height: number;
  testTokenConfigured: boolean;
  liveTokenConfigured: boolean;
  ready: boolean;
};
const parcelFields = [
  ["weight", "Weight (grams)", 50000],
  ["length", "Length (cm)", 200],
  ["width", "Width (cm)", 200],
  ["height", "Height (cm)", 200],
] as const;
const parcelOf = (d: FormData) =>
  Object.fromEntries(parcelFields.map(([k]) => [k, Number(d.get(k))]));
function ParcelInputs({ config }: { config: ShippingConfig }) {
  return (
    <div className="ad-fields-2">
      {parcelFields.map(([k, label, max]) => (
        <label className="ad-field" key={k}>
          <span>{label}</span>
          <input name={k} type="number" min={1} max={max} step="any" required defaultValue={config[k]} />
        </label>
      ))}
    </div>
  );
}

/** Studio → Shipping: the Delhivery account and the usual parcel. */
export function ShippingPage({ notify }: { notify: Notify }) {
  const [config, setConfig] = useState<ShippingConfig | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<ShippingConfig>("/admin/shipping").then(setConfig).catch((e) => setError(e.message));
  }, []);
  if (!config)
    return error ? <p className="ad-inline-error" role="alert">{error}</p> : <div className="ad-spinner" aria-label="Loading" />;
  const token = (mode: "Live" | "Test") => {
    const saved = mode === "Live" ? config.liveTokenConfigured : config.testTokenConfigured;
    return (
      <div>
        <label className="ad-field">
          <span>
            {mode} API token {saved && <span className="ad-pill good">Saved</span>}
          </span>
          <input
            name={mode.toLowerCase() + "Token"}
            type="password"
            autoComplete="new-password"
            placeholder={saved ? "Leave blank to keep the saved one" : ""}
            data-1p-ignore=""
            data-lpignore="true"
          />
          <small>
            {mode === "Live"
              ? "In Delhivery One: Settings → API Setup. It is shown only once, so paste it here straight away."
              : "Optional. Only if Delhivery gave you a separate test token."}
          </small>
        </label>
        {saved && (
          <label className="ad-check-row" style={{ marginBottom: 16 }}>
            <input name={`clear${mode}Token`} type="checkbox" />
            Remove the saved {mode.toLowerCase()} token
          </label>
        )}
      </div>
    );
  };
  return (
    <form
      className="ad-stack"
      key={JSON.stringify(config)}
      onSubmit={async (e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        const on = (k: string) => d.get(k) === "on";
        setBusy(true);
        setError("");
        try {
          setConfig(
            await api<ShippingConfig>(
              "/admin/shipping",
              send("PUT", {
                ...Object.fromEntries(
                  ["mode", "liveToken", "testToken", "pickupLocation", "gstin", "hsn"].map((k) => [k, String(d.get(k) || "")]),
                ),
                ...parcelOf(d),
                enabled: on("enabled"),
                clearLiveToken: on("clearLiveToken"),
                clearTestToken: on("clearTestToken"),
              }),
            ),
          );
          notify("Shipping settings saved.");
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Card title="Delhivery">
        <Toggle
          name="enabled"
          defaultChecked={config.enabled}
          label="Use Delhivery"
          hint="Checks PIN codes at checkout and adds a Ship with Delhivery button to confirmed orders. Nothing is booked until you press it."
        />
        <div className="ad-fields-2" style={{ marginTop: 20 }}>
          <label className="ad-field">
            <span>Environment</span>
            <select name="mode" defaultValue={config.mode}>
              <option value="live">Live: books real parcels</option>
              <option value="test">Test: Delhivery's practice system</option>
            </select>
          </label>
          <label className="ad-field">
            <span>Pickup location name</span>
            <input name="pickupLocation" maxLength={150} defaultValue={config.pickupLocation} />
            <small>Exactly as in Delhivery One → Settings → Pickup Location, including capital letters.</small>
          </label>
          {token("Live")}
          {token("Test")}
          <label className="ad-field">
            <span>GST number</span>
            <input name="gstin" className="ad-mono" maxLength={15} defaultValue={config.gstin} />
            <small>Delhivery may need it to book parcels.</small>
          </label>
          <label className="ad-field">
            <span>HSN code</span>
            <input name="hsn" className="ad-mono" inputMode="numeric" pattern="[0-9]{4,8}" required defaultValue={config.hsn} />
            <small>7117 is imitation jewellery.</small>
          </label>
        </div>
      </Card>
      <Card title="Usual parcel">
        <p className="ad-section-intro">Filled in for you when you ship an order. You can change it each time.</p>
        <ParcelInputs config={config} />
      </Card>
      {error && <p className="ad-inline-error" role="alert">{error}</p>}
      <div className="ad-row end">
        <button
          type="button"
          className="ad-btn"
          disabled={busy || !(config.mode === "live" ? config.liveTokenConfigured : config.testTokenConfigured)}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              notify((await api<{ message: string }>("/admin/shipping/test-connection", send("POST", {}))).message);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Check saved token
        </button>
        <button className="ad-btn primary" disabled={busy}>
          {busy ? "Saving…" : "Save shipping settings"}
        </button>
      </div>
    </form>
  );
}

const stages: Record<string, [label: string, tone: string]> = {
  booked: ["Waiting for pickup", "warn"],
  not_picked: ["Pickup missed", "bad"],
  in_transit: ["In transit", "info"],
  out_for_delivery: ["Out for delivery", "accent"],
  delivered: ["Delivered", "good"],
  returning: ["Coming back to you", "warn"],
  returned: ["Returned to you", "muted"],
  lost: ["Lost by Delhivery", "bad"],
};
/** Tomorrow's date in India, as the date field wants it. */
const tomorrow = () => new Date(Date.now() + (24 + 5.5) * 3600000).toISOString().slice(0, 10);

/** The Delhivery card on an order: book, print the label, ask for a pickup, follow and cancel. */
export function ShipmentCard({ order: o, data }: { order: Order; data: AdminData }) {
  const { notify, reload } = data;
  const [config, setConfig] = useState<ShippingConfig | null>(null);
  const [dialog, setDialog] = useState<"book" | "pickup" | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    api<ShippingConfig>("/admin/shipping").then(setConfig).catch(() => {});
  }, []);
  const s = o.shipment;
  const canBook = !s && ["Confirmed", "Processing"].includes(o.status);
  if (!config || (!s && !o.booking && !canBook)) return null;
  const base = `/admin/orders/${o.id}/shipment`;
  const run = async (name: string, path: string, body: unknown, done: string) => {
    setBusy(name);
    setError("");
    try {
      await api(path, send("POST", body));
      setDialog(null);
      notify(done);
    } catch (e) {
      setError((e as Error).message);
      if (!dialog) notify((e as Error).message, "bad");
    } finally {
      setBusy("");
      reload();
    }
  };
  const open = (d: "book" | "pickup") => {
    setError("");
    setDialog(d);
  };
  const reallyPaid = o.paymentStatus === "Paid" && o.gatewayMode !== "test";
  const waiting = !!s && ["booked", "not_picked"].includes(s.stage);
  const [stage, tone] = (s && stages[s.stage]) || [s?.status || "", "info"];
  const message =
    s &&
    `Hello ${o.name.split(" ")[0]}, your ZOUBA order ${shortId(o.id)} is on its way with Delhivery. ` +
      `Tracking number: ${s.waybill}. Follow it here: ${trackingUrl(s.waybill)}`;
  return (
    <Card title="Delhivery" action={s && <span className={"ad-pill " + tone}>{stage}</span>}>
      {s ? (
        <>
          <dl className="ad-dl">
            <div>
              <dt>Tracking number</dt>
              <dd>
                <a className="ad-link ad-mono" href={trackingUrl(s.waybill)} target="_blank" rel="noreferrer">
                  {s.waybill}
                </a>
                {s.mode === "test" && <small className="ad-sub">Test booking, no real parcel</small>}
              </dd>
            </div>
            {(s.location || s.note) && (
              <div>
                <dt>Latest update</dt>
                <dd>
                  {s.location || s.note}
                  {s.location && s.note && <small className="ad-sub">{s.note}</small>}
                </dd>
              </div>
            )}
            {s.pickup && (
              <div>
                <dt>Pickup requested</dt>
                <dd>
                  {s.pickup.date.split("-").reverse().join("/")}, {s.pickup.time}
                </dd>
              </div>
            )}
            {s.checkedAt && (
              <div>
                <dt>Last checked</dt>
                <dd>{dateTime(s.checkedAt)}</dd>
              </div>
            )}
          </dl>
          <div className="ad-row" style={{ marginTop: 16, flexWrap: "wrap" }}>
            {waiting && (
              <>
                <a className="ad-btn sm" href={`/api${base}/label`} target="_blank" rel="noreferrer">
                  Print label
                </a>
                <button className="ad-btn sm" disabled={!!busy} onClick={() => open("pickup")}>
                  Request pickup
                </button>
              </>
            )}
            {s.mode === "live" && !["delivered", "returned"].includes(s.stage) && (
              <a
                className="ad-btn sm"
                href={`https://wa.me/91${o.phone}?text=${encodeURIComponent(message || "")}`}
                target="_blank"
                rel="noreferrer"
              >
                Send tracking on WhatsApp
              </a>
            )}
            <button className="ad-btn sm" disabled={!!busy} onClick={() => run("refresh", base + "/refresh", {}, "Tracking updated.")}>
              {busy === "refresh" ? "Checking…" : "Update tracking"}
            </button>
            {waiting && (
              <button
                className="ad-btn sm danger"
                disabled={!!busy}
                onClick={() =>
                  confirm("Cancel this Delhivery shipment? The order itself stays open.") &&
                  run("cancel", base + "/cancel", {}, "Delhivery shipment cancelled.")
                }
              >
                {busy === "cancel" ? "Cancelling…" : "Cancel shipment"}
              </button>
            )}
          </div>
        </>
      ) : o.booking ? (
        <>
          <p>Delhivery didn't answer clearly when this order was booked. Check whether the parcel exists before doing anything else.</p>
          <button className="ad-btn primary" disabled={!!busy} onClick={() => run("refresh", base + "/refresh", {}, "Checked with Delhivery.")}>
            {busy ? "Checking…" : "Check with Delhivery"}
          </button>
        </>
      ) : !config.ready ? (
        <p>
          To book parcels from here, <a className="ad-link" href="#/admin/shipping">set up Delhivery</a>.
        </p>
      ) : o.paymentMode === "cod" && o.paymentStatus !== "Paid" ? (
        <p>Cash on delivery orders can't be shipped with Delhivery from here yet.</p>
      ) : (
        <button className="ad-btn primary" onClick={() => open("book")}>
          <Icon name="truck" /> Ship with Delhivery
        </button>
      )}
      {dialog === "book" && (
        <Dialog title="Ship with Delhivery" onClose={() => setDialog(null)}>
          <form
            className="ad-stack"
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              run(
                "book",
                base,
                { ...parcelOf(d), confirmUnpaid: d.get("confirmUnpaid") === "on" },
                config.mode === "test" ? "Test shipment booked." : "Parcel booked. Print the label next.",
              );
            }}
          >
            <p>
              {config.mode === "live"
                ? "This books a real parcel, and Delhivery charges your wallet for it."
                : "Test mode: this books a practice parcel only."}{" "}
              Enter the packed size.
            </p>
            <ParcelInputs config={config} />
            {!reallyPaid && config.mode === "live" && (
              <label className="ad-check-row">
                <input name="confirmUnpaid" type="checkbox" required />
                No real payment is recorded for this order, and Delhivery won't collect any. Ship it anyway.
              </label>
            )}
            {error && <p className="ad-inline-error" role="alert">{error}</p>}
            <div className="ad-row end">
              <button type="button" className="ad-btn" onClick={() => setDialog(null)}>
                Not now
              </button>
              <button className="ad-btn primary" disabled={!!busy}>
                {busy ? "Booking…" : "Book parcel"}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {dialog === "pickup" && (
        <Dialog title="Request a pickup" onClose={() => setDialog(null)}>
          <form
            className="ad-stack"
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              run("pickup", "/admin/shipping/pickup", { date: d.get("date"), time: d.get("time") }, "Pickup requested.");
            }}
          >
            <p>One pickup covers every parcel waiting at “{config.pickupLocation}”, not just this one.</p>
            <div className="ad-fields-2">
              <label className="ad-field">
                <span>Date</span>
                <input name="date" type="date" required defaultValue={tomorrow()} />
              </label>
              <label className="ad-field">
                <span>Time (India)</span>
                <input name="time" type="time" required defaultValue="14:00" />
              </label>
            </div>
            {error && <p className="ad-inline-error" role="alert">{error}</p>}
            <div className="ad-row end">
              <button type="button" className="ad-btn" onClick={() => setDialog(null)}>
                Not now
              </button>
              <button className="ad-btn primary" disabled={!!busy}>
                {busy ? "Requesting…" : "Request pickup"}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </Card>
  );
}
