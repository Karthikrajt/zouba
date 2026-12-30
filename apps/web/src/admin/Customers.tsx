import { useEffect, useState } from "react";
import { type Customer, api, money } from "../lib";
import type { AdminData } from "./Admin";
import {
  Card,
  EmptyState,
  Icon,
  PaymentPill,
  StatusPill,
  dateTime,
  shortId,
  timeAgo,
} from "./ui";

/** Loads the customer list once per page visit; it is not part of the shared admin data. */
function useCustomers(revisionKey: unknown) {
  const [list, setList] = useState<Customer[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<Customer[]>("/admin/customers")
      .then(setList)
      .catch((e) => setError(e.message));
  }, [revisionKey]);
  return { list, error };
}

const itemCount = (n: number) => `${n} item${n === 1 ? "" : "s"}`;
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "?";

export function CustomersList({ data }: { data: AdminData }) {
  const { list, error } = useCustomers(data.orders);
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  if (error)
    return (
      <EmptyState icon="alert" title="Customers could not be loaded">
        <p>{error}</p>
      </EmptyState>
    );
  if (!list) return <div className="ad-spinner" aria-label="Loading" />;
  const shown = list.filter(
    (c) =>
      !term ||
      [c.name, c.email, c.phone, c.address].join(" ").toLowerCase().includes(term),
  );
  return (
    <Card pad={false}>
      <div className="ad-toolbar">
        <p className="ad-muted">
          {list.length} registered customer{list.length === 1 ? "" : "s"}
        </p>
        <label className="ad-input-icon">
          <Icon name="search" size={16} />
          <input
            type="search"
            placeholder="Search name, email, phone, city"
            aria-label="Search customers"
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
                <th>Customer</th>
                <th>Contact</th>
                <th className="r">Orders</th>
                <th className="r">Paid total</th>
                <th>Last order</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id} onClick={() => (location.hash = "/admin/customers/" + encodeURIComponent(c.id))}>
                  <td data-label="Customer">
                    <span className="ad-cell-product">
                      <span className="ad-avatar sm" aria-hidden="true">
                        {initials(c.name)}
                      </span>
                      <a className="ad-strong" href={"#/admin/customers/" + encodeURIComponent(c.id)}>
                        {c.name}
                      </a>
                      {c.guest && <span className="ad-pill muted">Guest</span>}
                    </span>
                  </td>
                  <td data-label="Contact">
                    {c.email}
                    <small className="ad-sub">{c.phone ? "+91 " + c.phone : "No phone yet"}</small>
                  </td>
                  <td data-label="Orders" className="r ad-num">
                    {c.orders}
                  </td>
                  <td data-label="Paid total" className="r ad-num">
                    {money(c.paidTotal)}
                  </td>
                  <td data-label="Last order">
                    {c.lastOrderAt ? timeAgo(c.lastOrderAt) : <span className="ad-muted">No orders</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState icon="customers" title={list.length ? "No customers match" : "No customers yet"}>
          <p>
            {list.length
              ? "Try a different search."
              : "Customers appear here when they create an account on your store."}
          </p>
        </EmptyState>
      )}
    </Card>
  );
}

export function CustomerDetail({ id, data }: { id: string; data: AdminData }) {
  const { list, error } = useCustomers(data.orders);
  if (error)
    return (
      <EmptyState icon="alert" title="Customer could not be loaded">
        <p>{error}</p>
      </EmptyState>
    );
  if (!list) return <div className="ad-spinner" aria-label="Loading" />;
  const c = list.find((x) => x.id === decodeURIComponent(id));
  if (!c)
    return (
      <EmptyState icon="customers" title="Customer not found">
        <a className="ad-btn" href="#/admin/customers">
          Back to customers
        </a>
      </EmptyState>
    );
  // Guest buyers have no account: their orders are the guest orders with this email.
  const orders = data.orders.filter((o) =>
    c.guest ? !o.customerId && o.email.trim().toLowerCase() === c.email : o.customerId === c.id,
  );
  // Each distinct delivery address this customer has used, newest first.
  const addresses = [
    ...new Map(
      orders.map((o) => {
        const a = `${o.address}, ${o.city}, ${o.state} ${o.pin}`;
        return [a.toLowerCase(), { text: a, name: o.name, phone: o.phone }];
      }),
    ).values(),
  ];
  const open = orders.filter((o) => !["Delivered", "Returned", "Cancelled"].includes(o.status)).length;
  return (
    <div className="ad-stack">
      <a className="ad-back" href="#/admin/customers">
        <Icon name="back" size={16} /> Customers
      </a>
      <div className="ad-heading">
        <div className="ad-title-row">
          <span className="ad-avatar" aria-hidden="true">
            {initials(c.name)}
          </span>
          <div>
            <h1 className="ad-title-row">
              {c.name} {c.guest && <span className="ad-pill muted">Guest</span>}
            </h1>
            <p>{c.email}</p>
          </div>
        </div>
      </div>
      <div className="ad-kpis">
        {(
          [
            ["Orders", c.orders, `${open} open`],
            ["Paid total", money(c.paidTotal), "Paid and cash-received orders"],
            ["Last order", c.lastOrderAt ? timeAgo(c.lastOrderAt) : "None", c.lastOrderAt ? dateTime(c.lastOrderAt) : "No orders yet"],
          ] as const
        ).map(([label, value, note]) => (
          <article className="ad-kpi plain" key={label}>
            <small>{label}</small>
            <strong>{value}</strong>
            <span>{note}</span>
          </article>
        ))}
      </div>
      <div className="ad-grid-2">
        <Card title="Orders" pad={false}>
          {orders.length ? (
            <ul className="ad-list">
              {orders.map((o) => (
                <li key={o.id}>
                  <a href={"#/admin/orders/" + o.id}>
                    <span className="ad-list-main">
                      <b>{shortId(o.id)}</b>
                      <small>
                        {dateTime(o.createdAt)} · {itemCount(o.items.reduce((n, l) => n + l.quantity, 0))}
                      </small>
                    </span>
                    <PaymentPill status={o.paymentStatus} order={o} />
                    <StatusPill status={o.status} />
                    <span className="ad-num">{money(o.total)}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="orders" title="No orders yet" />
          )}
        </Card>
        <div className="ad-stack">
          <Card title="Contact">
            <p>
              <a className="ad-link" href={"mailto:" + c.email}>
                {c.email}
              </a>
            </p>
            {c.phone ? (
              <p>
                <a className="ad-link" href={"tel:+91" + c.phone}>
                  +91 {c.phone}
                </a>
              </p>
            ) : (
              <p className="ad-muted">Phone number appears after their first order.</p>
            )}
          </Card>
          <Card title={`Addresses (${addresses.length})`}>
            {addresses.length ? (
              <ul className="ad-addresses">
                {addresses.map((a) => (
                  <li key={a.text}>
                    <address>
                      <b>{a.name}</b>
                      <br />
                      {a.text}
                      <br />
                      +91 {a.phone}
                    </address>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="ad-muted">No delivery addresses yet.</p>
            )}
          </Card>
        </div>
      </div>
      {orders.length >= 1 && data.orders.length >= 200 && (
        <p className="ad-note">Only this customer's orders among the latest 200 store orders are shown.</p>
      )}
    </div>
  );
}
