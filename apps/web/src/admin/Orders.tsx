import { useState } from "react";
import { type Order, api, money, send } from "../lib";
import type { AdminData } from "./Admin";
import { ShipmentCard } from "./Shipping";
import {
  Card,
  Dialog,
  EmptyState,
  Icon,
  PaymentPill,
  StatusPill,
  Thumb,
  cashPending,
  dateTime,
  nextSteps,
  paymentModeLabel,
  shortId,
  statusLabel,
  timeAgo,
} from "./ui";

const filters: [key: string, label: string, test: (o: Order) => boolean][] = [
  ["all", "All", () => true],
  [
    "PendingManualConfirmation",
    "To confirm",
    (o) => o.status === "PendingManualConfirmation",
  ],
  ["PendingPayment", "Awaiting payment", (o) => o.status === "PendingPayment"],
  [
    "fulfil",
    "To fulfil",
    (o) => o.status === "Confirmed" || o.status === "Processing",
  ],
  ["Shipped", "Shipped", (o) => o.status === "Shipped"],
  ["Delivered", "Delivered", (o) => o.status === "Delivered"],
  ["Returned", "Returned", (o) => o.status === "Returned"],
  ["Cancelled", "Cancelled", (o) => o.status === "Cancelled"],
  ["cash", "Cash pending", cashPending],
  ["refund", "Refund due", (o) => o.paymentStatus === "RefundRequired"],
];

export function OrdersList({
  data,
  initialFilter,
}: {
  data: AdminData;
  initialFilter: string;
}) {
  const { orders } = data;
  const [filter, setFilter] = useState(
    filters.some(([k]) => k === initialFilter) ? initialFilter : "all",
  );
  const [q, setQ] = useState("");
  const test = filters.find(([k]) => k === filter)![2];
  const term = q.trim().toLowerCase();
  const shown = orders.filter(
    (o) =>
      test(o) &&
      (!term ||
        [o.id, o.name, o.email, o.phone, o.city, o.shipment?.waybill || "", ...o.items.map((l) => l.name)]
          .join(" ")
          .toLowerCase()
          .includes(term)),
  );
  return (
    <Card pad={false}>
      <div className="ad-toolbar">
        <div className="ad-tabs" role="tablist" aria-label="Filter orders">
          {filters.map(([key, label, t]) => {
            const n = orders.filter(t).length;
            if ((key === "refund" || key === "cash" || key === "Returned") && !n) return null;
            return (
              <button
                key={key}
                role="tab"
                aria-selected={filter === key}
                onClick={() => setFilter(key)}
              >
                {label}
                <span>{n}</span>
              </button>
            );
          })}
        </div>
        <label className="ad-input-icon">
          <Icon name="search" size={16} />
          <input
            type="search"
            placeholder="Search name, email, phone, item"
            aria-label="Search orders"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
      </div>
      {shown.length ? (
        <div className="ad-table-wrap">
          <table className="ad-table rows-link">
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th>Items</th>
                <th>Payment</th>
                <th>Status</th>
                <th className="r">Total</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((o) => (
                <tr
                  key={o.id}
                  onClick={() => (location.hash = "/admin/orders/" + o.id)}
                >
                  <td data-label="Order">
                    <a className="ad-strong" href={"#/admin/orders/" + o.id}>
                      {shortId(o.id)}
                    </a>
                    <small className="ad-sub">{dateTime(o.createdAt)}</small>
                  </td>
                  <td data-label="Customer">
                    <span className="ad-strong">{o.name}</span>
                    <small className="ad-sub">
                      {o.city}, {o.state}
                    </small>
                  </td>
                  <td data-label="Items">
                    {o.items.reduce((n, l) => n + l.quantity, 0)} item
                    {o.items.reduce((n, l) => n + l.quantity, 0) === 1 ? "" : "s"}
                    <small className="ad-sub ad-clip">
                      {o.items.map((l) => l.name).join(", ")}
                    </small>
                  </td>
                  <td data-label="Payment">
                    <PaymentPill status={o.paymentStatus} order={o} />
                    <small className="ad-sub">
                      {paymentModeLabel(o.paymentMode)}
                    </small>
                  </td>
                  <td data-label="Status">
                    <StatusPill status={o.status} />
                  </td>
                  <td data-label="Total" className="r ad-num">
                    {money(o.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          icon="orders"
          title={orders.length ? "No orders match" : "No orders yet"}
        >
          <p>
            {orders.length
              ? "Try a different filter or search."
              : "When customers place orders they'll appear here for you to confirm and fulfil."}
          </p>
        </EmptyState>
      )}
    </Card>
  );
}

const steps = ["Placed", "Confirmed", "Processing", "Shipped", "Delivered"];
const stepIndex: Record<string, number> = {
  PendingPayment: 0,
  PendingManualConfirmation: 0,
  Confirmed: 1,
  Processing: 2,
  Shipped: 3,
  Delivered: 4,
};

export function OrderDetail({ id, data }: { id: string; data: AdminData }) {
  const { orders, products, reload, notify } = data;
  const [busy, setBusy] = useState("");
  // "deliver": confirming delivery of a cash order; "cash": recording cash after delivery.
  const [asking, setAsking] = useState<"deliver" | "cash" | null>(null);
  const o = orders.find((x) => x.id === id);
  if (!o)
    return (
      <EmptyState icon="orders" title="Order not found">
        <p>It may be older than the latest 200 orders.</p>
        <a className="ad-btn" href="#/admin/orders">
          Back to orders
        </a>
      </EmptyState>
    );
  const step = stepIndex[o.status] ?? 0;
  const subtotal =
    o.subtotal ?? o.items.reduce((n, l) => n + l.unitPrice * l.quantity, 0);
  const discount = o.discount || 0;
  const shipping = o.shipping ?? o.total - subtotal + discount;
  const collectsCash =
    ["cod", "manual"].includes(o.paymentMode || "manual") && o.paymentStatus === "Unpaid";
  const change = async (status: string, cashReceived?: boolean) => {
    if (status === "Delivered" && collectsCash && cashReceived === undefined)
      return setAsking("deliver");
    if (
      status === "Cancelled" &&
      !confirm(
        `Cancel order ${shortId(o.id)}? Its items go back into stock` +
          (o.paymentStatus === "Paid"
            ? " and the order will be marked as needing a refund."
            : ".") +
          " This can't be undone.",
      )
    )
      return;
    setBusy(status);
    try {
      await api(
        "/admin/orders/" + o.id + "/status",
        send("PUT", { status, ...(cashReceived ? { cashReceived: true } : {}) }),
      );
      notify(
        `Order ${shortId(o.id)} is now ${statusLabel(status).toLowerCase()}` +
          (status === "Delivered" && collectsCash
            ? cashReceived
              ? ", with cash received."
              : ". Cash is still pending."
            : "."),
      );
      setAsking(null);
      reload();
    } catch (e) {
      notify((e as Error).message, "bad");
    } finally {
      setBusy("");
    }
  };
  const recordCash = async () => {
    setBusy("cash");
    try {
      await api("/admin/orders/" + o.id + "/cash-received", { method: "PUT" });
      notify(`Cash received recorded for ${shortId(o.id)}.`);
      setAsking(null);
      reload();
    } catch (e) {
      notify((e as Error).message, "bad");
    } finally {
      setBusy("");
    }
  };
  const restock = async () => {
    setBusy("restock");
    try {
      await api("/admin/orders/" + o.id + "/restock", { method: "PUT" });
      notify("The items are back in stock.");
      reload();
    } catch (e) {
      notify((e as Error).message, "bad");
    } finally {
      setBusy("");
    }
  };
  // A booked parcel is cancelled first, on the Delhivery card.
  const actions = (nextSteps[o.status] || []).filter(
    ([status]) => status !== "Cancelled" || (!o.shipment && !o.booking),
  );
  return (
    <div className="ad-stack">
      <a className="ad-back" href="#/admin/orders">
        <Icon name="back" size={16} /> Orders
      </a>
      <div className="ad-heading">
        <div>
          <h1 className="ad-title-row">
            Order {shortId(o.id)}
            <StatusPill status={o.status} />
            <PaymentPill status={o.paymentStatus} order={o} />
          </h1>
          <p>
            Placed {dateTime(o.createdAt)} ({timeAgo(o.createdAt)}) by {o.name}
          </p>
        </div>
        {cashPending(o) && (
          <button className="ad-btn primary" disabled={!!busy} onClick={() => setAsking("cash")}>
            <Icon name="cash" /> Mark cash received
          </button>
        )}
        {actions.length > 0 && (
          <div className="ad-row">
            {[...actions].reverse().map(([status, label]) => (
              <button
                key={status}
                className={
                  "ad-btn " + (status === "Cancelled" ? "danger" : "primary")
                }
                disabled={!!busy}
                onClick={() => change(status)}
              >
                {busy === status ? "Updating…" : label}
              </button>
            ))}
          </div>
        )}
      </div>
      {o.status === "Cancelled" ? (
        <div className="ad-banner bad">
          <Icon name="alert" />
          <span>
            This order was cancelled and its items were returned to stock.
            {o.paymentStatus === "RefundRequired" &&
              " It was paid, so a refund is due through your payment provider."}
          </span>
        </div>
      ) : o.status === "Returned" ? (
        <div className="ad-banner info">
          <Icon name="alert" />
          <span>
            This parcel came back.
            {o.paymentStatus === "Paid" && " The customer paid, so refund them in Razorpay if one is due."}
            {o.restockedAt ? " The items are back in stock." : " Check the items before putting them back in stock."}
          </span>
          {!o.restockedAt && (
            <button className="ad-btn sm" disabled={!!busy} onClick={restock}>
              Put back in stock
            </button>
          )}
        </div>
      ) : (
        <Card>
          <ol className="ad-steps" aria-label="Fulfilment progress">
            {steps.map((s, i) => (
              <li
                key={s}
                className={i < step ? "done" : i === step ? "current" : ""}
                aria-current={i === step ? "step" : undefined}
              >
                <span>{i < step ? <Icon name="check" size={14} /> : i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
          {o.status === "PendingPayment" && (
            <p className="ad-note">
              Waiting for the customer to finish paying online. It moves to
              Confirmed automatically once Razorpay confirms the payment.
            </p>
          )}
        </Card>
      )}
      <div className="ad-grid-2">
        <Card title={`Items (${o.items.reduce((n, l) => n + l.quantity, 0)})`} pad={false}>
          <ul className="ad-list static">
            {o.items.map((l, i) => {
              const p = products.find((x) => x.id === l.productId);
              return (
                <li key={i}>
                  <div>
                    <Thumb src={p?.image} size={48} />
                    <span className="ad-list-main">
                      {p ? (
                        <a className="ad-strong" href={"#/admin/products/" + p.id}>
                          {l.name}
                        </a>
                      ) : (
                        <b>{l.name}</b>
                      )}
                      <small>
                        {l.sku || p?.sku} · {money(l.unitPrice)} × {l.quantity}
                      </small>
                    </span>
                    <span className="ad-num">
                      {money(l.unitPrice * l.quantity)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          <dl className="ad-totals">
            <div>
              <dt>Subtotal</dt>
              <dd>{money(subtotal)}</dd>
            </div>
            {discount > 0 && (
              <div>
                <dt>Coupon {o.couponCode}</dt>
                <dd>−{money(discount)}</dd>
              </div>
            )}
            <div>
              <dt>Shipping</dt>
              <dd>{shipping ? money(shipping) : "Free"}</dd>
            </div>
            <div className="total">
              <dt>Total</dt>
              <dd>{money(o.total)}</dd>
            </div>
          </dl>
        </Card>
        <div className="ad-stack">
          <Card
            title="Customer"
            action={
              <a
                className="ad-link"
                href={
                  "#/admin/customers/" +
                  encodeURIComponent(o.customerId || "guest:" + o.email.trim().toLowerCase())
                }
              >
                {o.customerId ? "Profile" : "Guest buyer"} <Icon name="chevron" size={14} />
              </a>
            }
          >
            <p className="ad-strong">{o.name}</p>
            <p>
              <a className="ad-link" href={"mailto:" + o.email}>
                {o.email}
              </a>
            </p>
            <p>
              <a className="ad-link" href={"tel:+91" + o.phone}>
                +91 {o.phone}
              </a>
            </p>
          </Card>
          <Card title="Ship to">
            <address>
              {o.name}
              <br />
              {o.address}
              <br />
              {o.city}, {o.state} {o.pin}
            </address>
          </Card>
          <ShipmentCard key={o.id} order={o} data={data} />
          <Card title="Payment">
            <dl className="ad-dl">
              <div>
                <dt>Method</dt>
                <dd>{paymentModeLabel(o.paymentMode)}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>
                  <PaymentPill status={o.paymentStatus} order={o} />
                </dd>
              </div>
              {o.cashReceivedAt && (
                <div>
                  <dt>Cash received</dt>
                  <dd>
                    {dateTime(o.cashReceivedAt)}
                    {o.cashReceivedBy && <small className="ad-sub">by {o.cashReceivedBy}</small>}
                  </dd>
                </div>
              )}
              {o.gatewayMode && (
                <div>
                  <dt>Environment</dt>
                  <dd>{o.gatewayMode === "live" ? "Live" : "Test"}</dd>
                </div>
              )}
            </dl>
          </Card>
        </div>
      </div>
      {asking && (
        <Dialog
          title={asking === "deliver" ? "Order delivered — was cash received?" : "Record cash received?"}
          onClose={() => setAsking(null)}
        >
          <p className="ad-dialog-amount">
            <Icon name="cash" size={22} />
            <span>
              <b>{money(o.total)}</b>
              <small>
                {paymentModeLabel(o.paymentMode)} · {o.name}
              </small>
            </span>
          </p>
          <p>
            {asking === "deliver"
              ? "Confirm whether the full amount was collected. If not, the order is marked Delivered with cash pending, and you can record the cash later."
              : "This marks the order as paid in cash and adds it to your paid revenue."}
          </p>
          <div className="ad-row end">
            {asking === "deliver" ? (
              <>
                <button className="ad-btn" disabled={!!busy} onClick={() => change("Delivered", false)}>
                  Not yet
                </button>
                <button className="ad-btn primary" disabled={!!busy} onClick={() => change("Delivered", true)}>
                  {busy ? "Saving…" : "Yes, cash received"}
                </button>
              </>
            ) : (
              <>
                <button className="ad-btn" onClick={() => setAsking(null)}>
                  Cancel
                </button>
                <button className="ad-btn primary" disabled={!!busy} onClick={recordCash}>
                  {busy ? "Saving…" : "Cash received"}
                </button>
              </>
            )}
          </div>
        </Dialog>
      )}
    </div>
  );
}
