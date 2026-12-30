import { useCallback, useEffect, useState } from "react";
import { api, money, send } from "../lib";
import type { Notify } from "./Admin";
import { Card, Dialog, EmptyState, Icon, Toggle } from "./ui";

type Coupon = {
  code: string;
  type: "percent" | "flat";
  /** A percentage or rupees, by type. */
  value: number;
  minOrder: number;
  /** Rupee ceiling for a percentage; null for none. */
  maxDiscount: number | null;
  /** Last day it works (YYYY-MM-DD, India time); null for no end. */
  endsOn: string | null;
  maxUses: number | null;
  active: boolean;
};
type Listed = Coupon & { uses: number; discountGiven: number; expired: boolean };

const dayText = (d: string) =>
  new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const offText = (c: Coupon) =>
  c.type === "flat"
    ? `${money(c.value)} off`
    : `${c.value}% off${c.maxDiscount ? `, up to ${money(c.maxDiscount)}` : ""}`;
const statusOf = (c: Listed): [label: string, tone: string] =>
  !c.active
    ? ["Off", "muted"]
    : c.expired
      ? ["Expired", "bad"]
      : c.maxUses !== null && c.uses >= c.maxUses
        ? ["Fully used", "warn"]
        : ["On", "good"];

/** Studio → Coupons: the codes customers can type at checkout. */
export function CouponsPage({ notify }: { notify: Notify }) {
  const [list, setList] = useState<Listed[] | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Listed | "new" | null>(null);
  const load = useCallback(
    () =>
      api<Listed[]>("/admin/coupons")
        .then(setList)
        .catch((e) => setError(e.message)),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const close = useCallback(() => setEditing(null), []);
  if (error)
    return (
      <EmptyState icon="alert" title="Coupons could not be loaded">
        <p>{error}</p>
      </EmptyState>
    );
  if (!list) return <div className="ad-spinner" aria-label="Loading" />;
  const add = (
    <button className="ad-btn primary" onClick={() => setEditing("new")}>
      <Icon name="plus" size={16} /> Add coupon
    </button>
  );
  return (
    <div className="ad-stack">
      <Card pad={false}>
        {list.length ? (
          <>
            <div className="ad-toolbar">
              <p className="ad-muted">
                {list.length} coupon{list.length === 1 ? "" : "s"}
              </p>
              <div style={{ marginLeft: "auto" }}>{add}</div>
            </div>
            <div className="ad-table-wrap">
              <table className="ad-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Discount</th>
                    <th>Used</th>
                    <th>Ends</th>
                    <th>Status</th>
                    <th className="r">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((c) => {
                    const [label, tone] = statusOf(c);
                    return (
                      <tr key={c.code}>
                        <td data-label="Code">
                          <b className="ad-strong ad-mono">{c.code}</b>
                        </td>
                        <td data-label="Discount">
                          {offText(c)}
                          {c.minOrder > 0 && <small className="ad-sub">Orders from {money(c.minOrder)}</small>}
                        </td>
                        <td data-label="Used">
                          {c.uses}
                          {c.maxUses !== null && ` of ${c.maxUses}`}
                          {c.discountGiven > 0 && <small className="ad-sub">{money(c.discountGiven)} given</small>}
                        </td>
                        <td data-label="Ends">{c.endsOn ? dayText(c.endsOn) : <span className="ad-muted">No end date</span>}</td>
                        <td data-label="Status">
                          <span className={"ad-pill " + tone}>{label}</span>
                        </td>
                        <td data-label="Actions" className="r">
                          <button className="ad-btn sm" aria-label={`Edit ${c.code}`} onClick={() => setEditing(c)}>
                            Edit
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <EmptyState icon="coupons" title="No coupons yet">
            <p>Add a code, then share it with your customers.</p>
            {add}
          </EmptyState>
        )}
      </Card>
      <p className="ad-note">
        Each customer can use a code once, checked by phone number and email. The discount comes off the products, not
        the delivery fee. Cancelling an order gives the use back.
      </p>
      {editing && (
        <CouponForm
          coupon={editing === "new" ? null : editing}
          onClose={close}
          onDone={(message) => {
            setEditing(null);
            notify(message);
            void load();
          }}
        />
      )}
    </div>
  );
}

function CouponForm({
  coupon,
  onClose,
  onDone,
}: {
  coupon: Listed | null;
  onClose: () => void;
  onDone: (m: string) => void;
}) {
  const [type, setType] = useState<Coupon["type"]>(coupon?.type || "percent");
  const [active, setActive] = useState(coupon?.active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Dialog title={coupon ? `Edit ${coupon.code}` : "Add coupon"} onClose={onClose}>
      <form
        className="ad-stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          const number = (k: string) => {
            const v = String(d.get(k) ?? "").trim();
            return v ? Number(v) : null;
          };
          setBusy(true);
          setError("");
          try {
            const saved = await api<Coupon>(
              "/admin/coupons" + (coupon ? "/" + coupon.code : ""),
              send(coupon ? "PUT" : "POST", {
                code: d.get("code"),
                type,
                value: number("value"),
                minOrder: number("minOrder") ?? 0,
                maxDiscount: number("maxDiscount"),
                endsOn: d.get("endsOn") || null,
                maxUses: number("maxUses"),
                active,
              }),
            );
            onDone(`${saved.code} saved. It is ${saved.active ? "on" : "off"}.`);
          } catch (err) {
            setError((err as Error).message);
            setBusy(false);
          }
        }}
      >
        {!coupon && (
          <label className="ad-field">
            <span>Code</span>
            <input
              name="code"
              className="ad-mono"
              required
              minLength={3}
              maxLength={20}
              pattern="[A-Za-z0-9]+"
              title="Letters and numbers only"
              placeholder="WELCOME10"
              autoComplete="off"
              autoCapitalize="characters"
            />
            <small>Letters and numbers. You can't change it later.</small>
          </label>
        )}
        <div className="ad-fields-2">
          <label className="ad-field">
            <span>Type</span>
            <select className="ad-select" value={type} onChange={(e) => setType(e.target.value as Coupon["type"])}>
              <option value="percent">Percentage (%)</option>
              <option value="flat">Amount (₹)</option>
            </select>
          </label>
          <label className="ad-field">
            <span>{type === "percent" ? "Percent off" : "Amount off (₹)"}</span>
            <input
              name="value"
              type="number"
              required
              min="1"
              max={type === "percent" ? 90 : 100000}
              step={type === "percent" ? "1" : "0.01"}
              defaultValue={coupon?.value}
            />
          </label>
        </div>
        {type === "percent" && (
          <label className="ad-field">
            <span>Maximum discount (₹)</span>
            <input name="maxDiscount" type="number" min="1" step="0.01" defaultValue={coupon?.maxDiscount ?? ""} />
            <small>Optional. For example, 200 makes it “10% off, up to ₹200”.</small>
          </label>
        )}
        <label className="ad-field">
          <span>Minimum order (₹)</span>
          <input
            name="minOrder"
            type="number"
            min="0"
            step="0.01"
            required={type === "flat"}
            defaultValue={coupon?.minOrder || ""}
          />
          <small>{type === "flat" ? "Must be more than the amount off." : "Optional. Counts products only."}</small>
        </label>
        <div className="ad-fields-2">
          <label className="ad-field">
            <span>Last day</span>
            <input name="endsOn" type="date" defaultValue={coupon?.endsOn || ""} />
            <small>Optional.</small>
          </label>
          <label className="ad-field">
            <span>Total uses</span>
            <input name="maxUses" type="number" min="1" step="1" defaultValue={coupon?.maxUses ?? ""} />
            <small>Optional. Blank means no limit.</small>
          </label>
        </div>
        <Toggle checked={active} onChange={setActive} label="Coupon is on" hint="Turned off, the code stops working at checkout." />
        {error && (
          <p className="ad-inline-error" role="alert">
            {error}
          </p>
        )}
        <div className="ad-row end">
          <button type="button" className="ad-btn" onClick={onClose}>
            Cancel
          </button>
          <button className="ad-btn primary" disabled={busy}>
            {busy ? "Saving…" : "Save coupon"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
