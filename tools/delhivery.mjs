/**
 * Delhivery (B2C) shipping: settings, PIN code checks, booking, labels, pickups, cancelling and
 * tracking. API tokens are encrypted at rest and never returned by the API.
 * Endpoints follow https://delhivery-express-api-doc.readme.io (checked December 2026). Exact
 * fields sit behind Delhivery's login, so replies are read leniently and failures shown as sent.
 */
import { seal, unseal } from "./payment-core.mjs";

const HOSTS = {
  test: "https://staging-express.delhivery.com",
  live: "https://track.delhivery.com",
};
const defaults = {
  enabled: false,
  mode: "live",
  testToken: "",
  liveToken: "",
  pickupLocation: "",
  gstin: "",
  hsn: "7117", // imitation jewellery
  weight: 200,
  length: 15,
  width: 12,
  height: 5,
};
const SYNC_EVERY = 30 * 60 * 1000;
const PIN_CACHE_MS = 12 * 3600 * 1000;
const FINAL = ["delivered", "returned", "cancelled"];
const BEFORE_PICKUP = ["booked", "not_picked"];

/** Delhivery refuses & # % ; and \ in text. */
export const cleanText = (v) => String(v ?? "").replace(/[&#%;\\]/g, " ").replace(/\s+/g, " ").trim();
/** The reference Delhivery sees: the order's short id, longer to stay unique, "-2" for a second booking. */
export const orderRef = (order) =>
  order.id.slice(0, 13).toUpperCase() + (order.pastShipments?.length ? "-" + (order.pastShipments.length + 1) : "");
/** Our stage for a Delhivery status. StatusType: UD going out, DL finished, RT coming back. */
export function shipmentStage(status, type) {
  const s = String(status || "").trim().toLowerCase();
  const t = String(type || "").trim().toUpperCase();
  if (s === "cancelled" || s === "canceled") return "cancelled";
  if (s === "lost") return "lost";
  if (s === "rto") return t === "RT" ? "returning" : "returned";
  if (t === "RT") return "returning";
  if (s === "delivered") return "delivered";
  if (["manifested", "open", "scheduled"].includes(s)) return "booked";
  if (s === "not picked") return "not_picked";
  if (s === "dispatched" || s === "out for delivery") return "out_for_delivery";
  if (["in transit", "pending", "picked up"].includes(s)) return "in_transit";
  return null; // unknown: show Delhivery's words, change nothing
}

/** An error whose message can be shown in Studio. `unknown` means Delhivery may still have acted. */
class ShippingError extends Error {
  constructor(message, status = 502, unknown = false) {
    super(message);
    this.status = status;
    this.unknown = unknown;
  }
}
const bad = (message) => new ShippingError(message, 400);
const conflict = (message) => new ShippingError(message, 409);
const inRange = (v, min, max) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

export function createShipping(db, key, { fetcher = fetch, log = console.error, baseUrl = "" } = {}) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS shipping(id INTEGER PRIMARY KEY,data TEXT NOT NULL);CREATE TABLE IF NOT EXISTS shipping_audit(id INTEGER PRIMARY KEY,actor TEXT NOT NULL,event TEXT NOT NULL,created_at TEXT NOT NULL);",
  );
  const read = () => {
    const row = db.prepare("SELECT data FROM shipping WHERE id=1").get();
    return row ? { ...defaults, ...unseal(row.data, key) } : { ...defaults };
  };
  const audit = (actor, event) =>
    db
      .prepare("INSERT INTO shipping_audit(actor,event,created_at) VALUES(?,?,?)")
      .run(actor, event, new Date().toISOString());
  const ready = (c) => c.enabled && !!c[c.mode + "Token"] && !!c.pickupLocation;
  const adminView = () => {
    const { testToken, liveToken, ...rest } = read();
    return { ...rest, testTokenConfigured: !!testToken, liveTokenConfigured: !!liveToken, ready: ready(read()) };
  };

  const getOrder = (id) => {
    const row = db.prepare("SELECT data FROM orders WHERE id=?").get(id);
    if (!row) throw new ShippingError("Order not found.", 404);
    return JSON.parse(row.data);
  };
  /** Changes the order as it is now, not as it was before a call to Delhivery. */
  const updateOrder = (id, change) => {
    const o = getOrder(id);
    change(o);
    db.prepare("UPDATE orders SET data=? WHERE id=?").run(JSON.stringify(o), id);
    return o;
  };
  const shippedOrders = () =>
    db
      .prepare("SELECT data FROM orders WHERE json_extract(data,'$.shipment.waybill') IS NOT NULL")
      .all()
      .map((r) => JSON.parse(r.data));

  async function send(c, mode, path, { query, json, form, timeout = 15000 } = {}) {
    const token = c[mode + "Token"];
    if (!token) throw conflict(`Add your ${mode} Delhivery API token in Studio → Shipping first.`);
    const url = new URL(path, baseUrl || HOSTS[mode]);
    for (const [k, v] of Object.entries(query || {})) url.searchParams.set(k, v);
    let r, text;
    try {
      r = await fetcher(url, {
        method: json || form ? "POST" : "GET",
        headers: {
          Authorization: `Token ${token}`,
          Accept: "application/json",
          ...(json ? { "Content-Type": "application/json" } : {}),
          ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
        },
        ...(json ? { body: JSON.stringify(json) } : {}),
        ...(form ? { body: new URLSearchParams(form).toString() } : {}),
        signal: AbortSignal.timeout(timeout),
      });
      text = await r.text();
    } catch {
      throw new ShippingError("Delhivery could not be reached.", 502, true);
    }
    if (r.status === 401 || r.status === 403)
      throw new ShippingError("Delhivery refused the API token. Check it in Studio → Shipping.");
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    if (r.status >= 500) throw new ShippingError("Delhivery had a problem. Try again shortly.", 502, true);
    if (!r.ok) throw new ShippingError("Delhivery said: " + (reason(data) || `HTTP ${r.status}`));
    if (!data || typeof data !== "object")
      throw new ShippingError("Delhivery sent a reply this store can't read.", 502, true);
    return data;
  }
  /** Delhivery's own explanation, wherever this endpoint puts it. */
  function reason(d) {
    if (!d || typeof d !== "object") return "";
    const pkg = Array.isArray(d.packages) ? d.packages[0] : null;
    return [pkg?.remarks, pkg?.remark, d.rmk, d.remark, d.Error, d.error, d.message, d.detail, d.pickup_date, d.pickup_time, d.pickup_location]
      .flat()
      .filter((x) => typeof x === "string" && x.trim())
      .filter((x, i, all) => all.indexOf(x) === i)
      .join(" · ")
      .slice(0, 300);
  }

  const track = async (c, mode, query) => {
    const d = await send(c, mode, "/api/v1/packages/json/", { query });
    if (d.Error && !/no such|not found/i.test(d.Error)) throw new ShippingError("Delhivery said: " + reason(d));
    return (Array.isArray(d.ShipmentData) ? d.ShipmentData : [])
      .map((x) => x?.Shipment)
      .filter((x) => x?.AWB && x.Status);
  };
  /** Copies a tracking result onto the order and moves the order's own status forward to match. */
  const applyTracking = (o, info) => {
    const s = o.shipment;
    const { Status: st } = info;
    const stage = shipmentStage(st.Status, st.StatusType);
    s.status = String(st.Status || "").slice(0, 100);
    s.statusAt = String(st.StatusDateTime || "").slice(0, 40);
    s.location = String(st.StatusLocation || "").slice(0, 150);
    s.note = String(st.Instructions || "").slice(0, 200);
    s.checkedAt = new Date().toISOString();
    if (!stage) return;
    s.stage = stage;
    if (o.status === "Cancelled") return;
    if (stage === "returned") o.status = "Returned";
    else if (stage === "delivered") o.status = "Delivered";
    else if (["in_transit", "out_for_delivery", "returning"].includes(stage) && ["Confirmed", "Processing"].includes(o.status))
      o.status = "Shipped";
    // Cancelled in Delhivery One: set it aside so the order can be booked again.
    if (stage === "cancelled") archive(o);
  };
  const archive = (o) => {
    o.pastShipments = [...(o.pastShipments || []), { ...o.shipment, stage: "cancelled", cancelledAt: new Date().toISOString() }];
    delete o.shipment;
  };
  const newShipment = (o, waybill) => {
    const { booking } = o;
    delete o.booking;
    o.shipment = { waybill, ...booking, status: "Manifested", stage: "booked" };
    if (o.status === "Confirmed") o.status = "Processing";
  };

  const busy = new Set();
  /** One Delhivery action at a time per order, so a double click can't book two parcels. */
  const exclusive = async (id, run) => {
    if (busy.has(id)) throw conflict("Still working on this order. Wait a moment.");
    busy.add(id);
    try {
      return await run();
    } finally {
      busy.delete(id);
    }
  };

  /** Books one parcel. `input` holds the parcel's grams and centimetres. */
  const book = (id, input, actor) =>
    exclusive(id, async () => {
      const c = read();
      if (!ready(c)) throw conflict("Finish the Delhivery setup in Studio → Shipping first.");
      let o = getOrder(id);
      if (o.shipment) throw conflict("This order already has a Delhivery shipment.");
      if (!["Confirmed", "Processing"].includes(o.status))
        throw conflict("Only confirmed orders can be shipped.");
      if (o.paymentMode === "cod" && o.paymentStatus !== "Paid")
        throw conflict("Cash on delivery orders can't be shipped with Delhivery yet.");
      const reallyPaid = o.paymentStatus === "Paid" && o.gatewayMode !== "test";
      if (!reallyPaid && c.mode === "live" && input.confirmUnpaid !== true)
        throw conflict("No real payment is recorded for this order. Confirm that you want to ship it anyway.");
      const { weight, length, width, height } = input;
      if (!inRange(weight, 1, 50000)) throw bad("Enter the packed weight in grams.");
      if (![length, width, height].every((v) => inRange(v, 1, 200)))
        throw bad("Enter the parcel's length, width and height in centimetres.");
      // An earlier try got no clear answer: that parcel may exist, in the environment it was sent to.
      if (o.booking) {
        const [found] = await track(c, o.booking.mode, { ref_ids: o.booking.ref });
        if (found)
          return updateOrder(id, (x) => {
            newShipment(x, String(found.AWB));
            applyTracking(x, found);
          });
      }
      // Saved before asking Delhivery, so an unclear answer or a restart is never forgotten.
      o = updateOrder(id, (x) => {
        x.booking = {
          ref: orderRef(x),
          mode: c.mode,
          weight, length, width, height,
          bookedAt: new Date().toISOString(),
          bookedBy: actor,
        };
      });
      const payload = {
        pickup_location: { name: c.pickupLocation },
        shipments: [
          {
            order: o.booking.ref,
            name: cleanText(o.name),
            add: cleanText(o.address),
            pin: o.pin,
            city: cleanText(o.city),
            state: cleanText(o.state),
            country: "India",
            phone: o.phone,
            payment_mode: "Prepaid",
            cod_amount: "0",
            // What the customer paid, so coupons are included.
            total_amount: String(o.total),
            products_desc: cleanText(o.items.map((l) => `${l.name} x${l.quantity}`).join(", ")).slice(0, 200),
            quantity: String(o.items.reduce((n, l) => n + l.quantity, 0)),
            weight: String(weight),
            shipment_length: length,
            shipment_width: width,
            shipment_height: height,
            shipping_mode: "Surface",
            order_date: o.createdAt.slice(0, 19).replace("T", " "),
            hsn_code: c.hsn,
            ...(c.gstin ? { seller_gst_tin: c.gstin } : {}),
          },
        ],
      };
      let d;
      try {
        d = await send(c, c.mode, "/api/cmu/create.json", {
          form: { format: "json", data: JSON.stringify(payload) },
        });
      } catch (e) {
        if (!e.unknown) updateOrder(id, (x) => delete x.booking);
        else e.message += " The parcel may or may not be booked. Press Book again: the store checks first, so it won't be booked twice.";
        throw e;
      }
      const pkg = Array.isArray(d.packages) ? d.packages[0] : null;
      if (!pkg?.waybill || /^(fail|error)/i.test(String(pkg.status || ""))) {
        const why = reason(d);
        // A duplicate reference means an earlier try did reach Delhivery: keep it to look up next time.
        if (/duplicate/i.test(why)) {
          const [found] = await track(c, c.mode, { ref_ids: o.booking.ref });
          if (found)
            return updateOrder(id, (x) => {
              newShipment(x, String(found.AWB));
              applyTracking(x, found);
            });
          throw new ShippingError("Delhivery already has this order but isn't showing it yet. Try again in a few minutes.");
        }
        updateOrder(id, (x) => delete x.booking);
        throw new ShippingError("Delhivery didn't accept the parcel: " + (why || "no reason given") + ".");
      }
      audit(actor, "shipment_booked");
      return updateOrder(id, (x) => newShipment(x, String(pkg.waybill)));
    });

  const cancel = (id, actor) =>
    exclusive(id, async () => {
      const o = getOrder(id);
      if (!o.shipment) throw conflict("This order has no Delhivery shipment.");
      if (!BEFORE_PICKUP.includes(o.shipment.stage))
        throw conflict("Delhivery already has this parcel, so it can't be cancelled here.");
      const d = await send(read(), o.shipment.mode, "/api/p/edit", {
        json: { waybill: o.shipment.waybill, cancellation: "true" },
      });
      if (d.status === false || d.success === false || /^(fail|error|false)/i.test(String(d.status ?? "")) || d.error)
        throw new ShippingError("Delhivery didn't cancel it: " + (reason(d) || "no reason given") + ".");
      audit(actor, "shipment_cancelled");
      return updateOrder(id, archive);
    });

  /** The printable 4×6 inch label: a link to Delhivery's PDF. */
  const label = async (id) => {
    const o = getOrder(id);
    if (!o.shipment) throw conflict("This order has no Delhivery shipment.");
    const d = await send(read(), o.shipment.mode, "/api/p/packing_slip", {
      query: { wbns: o.shipment.waybill, pdf: "true", pdf_size: "4R" },
    });
    const link = d.packages?.[0]?.pdf_download_link;
    if (typeof link !== "string" || !/^https:\/\//.test(link))
      throw new ShippingError("The label isn't ready yet. Try again in a minute.");
    return link;
  };

  /** Asks Delhivery to come once for every parcel still waiting at the pickup address. */
  const pickup = (input, actor) =>
    exclusive("pickup", async () => {
      const c = read();
      if (!ready(c)) throw conflict("Finish the Delhivery setup in Studio → Shipping first.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time))
        throw bad("Choose a pickup date and time.");
      // Dates are Indian dates, wherever the server runs.
      const today = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
      if (input.date < today) throw bad("Choose today or a later date.");
      const waiting = shippedOrders().filter(
        (o) => o.shipment.mode === c.mode && BEFORE_PICKUP.includes(o.shipment.stage) && o.status !== "Cancelled",
      );
      if (!waiting.length) throw conflict("No parcels are waiting for pickup.");
      let d;
      try {
        d = await send(c, c.mode, "/fm/request/new/", {
          json: {
            pickup_date: input.date,
            pickup_time: input.time + ":00",
            pickup_location: c.pickupLocation,
            expected_package_count: waiting.length,
          },
        });
      } catch (e) {
        if (e.unknown) e.message += " The pickup may still have been requested, so check Delhivery One before trying again.";
        throw e;
      }
      if (!d.pickup_id) throw new ShippingError("Delhivery didn't accept the pickup: " + (reason(d) || "no reason given") + ".");
      const booked = { id: String(d.pickup_id), date: input.date, time: input.time };
      for (const o of waiting) updateOrder(o.id, (x) => x.shipment && (x.shipment.pickup = booked));
      audit(actor, "pickup_requested");
      return { ...booked, parcels: waiting.length };
    });

  /** Settles a booking that got no clear answer: found at Delhivery, or safe to forget. */
  const settle = (id) =>
    exclusive(id, async () => {
      const { booking } = getOrder(id);
      const [found] = await track(read(), booking.mode, { ref_ids: booking.ref });
      // A new parcel can take a moment to show up, so "not found" counts only after a while.
      if (!found && Date.now() - Date.parse(booking.bookedAt) < 5 * 60 * 1000)
        throw conflict("Delhivery isn't showing this parcel yet. Check again in 5 minutes.");
      updateOrder(id, (x) => {
        if (!found) return delete x.booking;
        newShipment(x, String(found.AWB));
        applyTracking(x, found);
      });
    });

  let lastSync = 0;
  let syncing = null;
  /** Fetches the latest status of every parcel still on its way (or just one order's). */
  const sync = async (id) => {
    const c = read();
    const open = id
      ? [getOrder(id)].filter((o) => o.shipment)
      : shippedOrders().filter((o) => !FINAL.includes(o.shipment.stage));
    if (id && !open.length) throw conflict("This order has no Delhivery shipment.");
    for (const mode of ["test", "live"]) {
      const list = open.filter((o) => o.shipment.mode === mode);
      if (!id && !c[mode + "Token"]) continue;
      for (let i = 0; i < list.length; i += 10) {
        const batch = list.slice(i, i + 10);
        const results = await track(c, mode, { waybill: batch.map((o) => o.shipment.waybill).join(",") });
        for (const o of batch) {
          const info = results.find((x) => String(x.AWB) === o.shipment.waybill);
          // Skipped if the shipment was cancelled while Delhivery was answering.
          if (info) updateOrder(o.id, (x) => x.shipment?.waybill === o.shipment.waybill && applyTracking(x, info));
        }
      }
    }
  };
  /** Background refresh, at most every half hour. Never throws. */
  const syncIfDue = () => {
    if (syncing || Date.now() - lastSync < SYNC_EVERY) return syncing;
    lastSync = Date.now();
    syncing = sync()
      .catch((e) => log("Delhivery tracking refresh failed:", e.message))
      .finally(() => (syncing = null));
    return syncing;
  };

  const pins = new Map();
  /**
   * Whether Delhivery delivers prepaid parcels to a PIN code. If it can't be asked, the answer is
   * yes with `checked: false`: a Delhivery problem must not stop the shop from selling.
   */
  const checkPin = async (pin) => {
    const open = { checked: false, serviceable: true };
    try {
      const c = read();
      if (!ready(c)) return open;
      const id = c.mode + pin;
      const hit = pins.get(id);
      if (hit && hit.until > Date.now()) return hit.answer;
      const d = await send(c, c.mode, "/c/api/pin-codes/json/", { query: { filter_codes: pin }, timeout: 4000 });
      if (!Array.isArray(d.delivery_codes)) return open;
      const code = d.delivery_codes
        .map((x) => x?.postal_code)
        .find((x) => x && (x.pin === undefined || String(x.pin) === pin));
      const yes = (v) => String(v ?? "").trim().toUpperCase() === "Y";
      const blocked = yes(code?.embargo) || /embargo/i.test(`${code?.remarks ?? ""} ${code?.remark ?? ""}`);
      const answer = { checked: true, serviceable: !!code && yes(code.pre_paid) && !blocked };
      if (pins.size >= 5000) pins.clear();
      pins.set(id, { answer, until: Date.now() + PIN_CACHE_MS });
      return answer;
    } catch (e) {
      log("Delhivery PIN check skipped:", e.message);
      return open;
    }
  };

  /** Blank tokens keep the saved ones; clear…Token removes them. */
  const save = (input, actor) => {
    const c = read();
    const text = (k) => String(input[k] ?? "").trim();
    const token = (mode) => {
      if (input[`clear${mode}Token`] === true) return "";
      const v = text(mode.toLowerCase() + "Token");
      if (v && !/^[\x21-\x7e]{8,200}$/.test(v)) throw bad("That API token doesn't look right.");
      return v || c[mode.toLowerCase() + "Token"];
    };
    const next = {
      enabled: input.enabled === true,
      mode: input.mode,
      testToken: token("Test"),
      liveToken: token("Live"),
      pickupLocation: text("pickupLocation"),
      gstin: text("gstin").toUpperCase(),
      hsn: text("hsn"),
      weight: input.weight,
      length: input.length,
      width: input.width,
      height: input.height,
    };
    if (!["test", "live"].includes(next.mode)) throw bad("Choose Test or Live.");
    if (next.pickupLocation.length > 150) throw bad("The pickup location name is too long.");
    if (next.gstin && !/^\d{2}[A-Z0-9]{13}$/.test(next.gstin)) throw bad("A GST number has 15 characters, e.g. 29ABCDE1234F1Z5.");
    if (!/^\d{4,8}$/.test(next.hsn)) throw bad("The HSN code is 4 to 8 digits. Imitation jewellery is 7117.");
    if (!inRange(next.weight, 1, 50000) || ![next.length, next.width, next.height].every((v) => inRange(v, 1, 200)))
      throw bad("Enter the usual parcel weight in grams and its size in centimetres.");
    if (next.enabled && !ready(next))
      throw bad(`To switch Delhivery on, add the ${next.mode} API token and the pickup location name.`);
    db.prepare("INSERT INTO shipping VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data").run(seal(next, key));
    pins.clear();
    audit(actor, "shipping_configuration_updated");
    return adminView();
  };
  /** A read-only call that proves the saved token works. */
  const testConnection = async () => {
    const c = read();
    const d = await send(c, c.mode, "/c/api/pin-codes/json/", { query: { filter_codes: "110001" } });
    if (!Array.isArray(d.delivery_codes)) throw new ShippingError("Delhivery answered, but not as expected. " + reason(d));
    return { message: `Delhivery accepted your ${c.mode} token. Nothing was booked.` };
  };

  return {
    checkPin,
    syncIfDue,
    /** Handles /admin/shipping… and /admin/orders/:id/shipment…; the caller has checked the admin. */
    async handle({ p, method, body, user, reply, fail, res, publicOrder }) {
      const m = /^\/admin\/orders\/([0-9a-f-]+)\/shipment(?:\/(cancel|refresh|label))?$/.exec(p);
      if (!m && !/^\/admin\/shipping(\/|$)/.test(p)) return false;
      try {
        if (p === "/admin/shipping" && method === "GET") reply(200, adminView());
        else if (p === "/admin/shipping" && method === "PUT") reply(200, save(body, user.id));
        else if (p === "/admin/shipping/test-connection" && method === "POST") reply(200, await testConnection());
        else if (p === "/admin/shipping/pickup" && method === "POST") reply(200, await pickup(body, user.email));
        else if (m && !m[2] && method === "POST") reply(200, publicOrder(await book(m[1], body, user.email)));
        else if (m?.[2] === "cancel" && method === "POST") reply(200, publicOrder(await cancel(m[1], user.email)));
        else if (m?.[2] === "refresh" && method === "POST") {
          const { shipment, booking } = getOrder(m[1]);
          await (booking && !shipment ? settle : sync)(m[1]);
          reply(200, publicOrder(getOrder(m[1])));
        } else if (m?.[2] === "label" && method === "GET") {
          // Opened as a link in a new tab, so problems are shown as plain text.
          try {
            res.writeHead(302, { Location: await label(m[1]) });
            res.end();
          } catch (e) {
            if (!(e instanceof ShippingError)) throw e;
            res.writeHead(e.status, { "Content-Type": "text/plain; charset=utf-8" });
            res.end(e.message);
          }
        } else fail(404, "Endpoint not found.");
      } catch (e) {
        if (!(e instanceof ShippingError)) throw e;
        fail(e.status, e.message);
      }
      return true;
    },
  };
}
