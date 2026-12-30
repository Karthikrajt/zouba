import { randomBytes, createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import {
  paymentDefaults,
  seal,
  unseal,
  credentials,
  paymentStatus,
  sanitizedConfig,
  mergePaymentConfig,
  validSignature,
  razorpayRequest,
  fetchCaptured,
} from "./payment-core.mjs";
/**
 * The 32-byte key that encrypts stored secrets (payment and marketing credentials):
 * ZOUBA_CONFIG_KEY, or a private key file created on first use for local development.
 */
export function loadConfigKey(root) {
  if (process.env.ZOUBA_CONFIG_KEY) {
    const key = Buffer.from(process.env.ZOUBA_CONFIG_KEY, "base64");
    if (key.length !== 32)
      throw Error("ZOUBA_CONFIG_KEY must be base64 encoding of 32 bytes.");
    return key;
  }
  const keyFile = path.join(root, ".local/payment-master.key");
  if (!existsSync(keyFile))
    writeFileSync(keyFile, randomBytes(32), { mode: 0o600, flag: "wx" });
  return readFileSync(keyFile);
}
/**
 * `onPaid(order)` runs after an order first becomes paid (e.g. to report a Purchase).
 * `orderProblem(order)` returns why an unpaid order can no longer be paid, or "".
 */
export function createPayments(db, root, { onPaid, orderProblem } = {}) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS integrations(id INTEGER PRIMARY KEY,data TEXT NOT NULL);CREATE TABLE IF NOT EXISTS payment_attempts(order_id TEXT PRIMARY KEY,provider_id TEXT UNIQUE,data TEXT NOT NULL);CREATE TABLE IF NOT EXISTS webhook_events(id TEXT PRIMARY KEY);CREATE TABLE IF NOT EXISTS payment_audit(id INTEGER PRIMARY KEY,actor TEXT NOT NULL,event TEXT NOT NULL,created_at TEXT NOT NULL);",
  );
  const key = loadConfigKey(root);
  const liveAllowed = process.env.ZOUBA_ALLOW_LIVE_PAYMENTS === "true";
  const read = () => {
    const row = db.prepare("SELECT data FROM integrations WHERE id=1").get();
    return row
      ? { ...paymentDefaults, ...unseal(row.data, key) }
      : { ...paymentDefaults };
  };
  const audit = (actor, event) =>
    db
      .prepare(
        "INSERT INTO payment_audit(actor,event,created_at) VALUES(?,?,?)",
      )
      .run(actor, event, new Date().toISOString());
  const getAttempt = (id) => {
    const row = db
      .prepare("SELECT data FROM payment_attempts WHERE order_id=?")
      .get(id);
    return row ? unseal(row.data, key) : null;
  };
  const saveAttempt = (a) =>
    db
      .prepare(
        "INSERT INTO payment_attempts VALUES(?,?,?) ON CONFLICT(order_id) DO UPDATE SET provider_id=excluded.provider_id,data=excluded.data",
      )
      .run(a.orderId, a.providerOrderId || null, seal(a, key));
  const getOrder = (id) => {
    const row = db.prepare("SELECT * FROM orders WHERE id=?").get(id);
    return row ? JSON.parse(row.data) : null;
  };
  const publicOptions = () => paymentStatus(read(), liveAllowed);
  const markCaptured = (attempt, paymentId, eventId) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      if (
        eventId &&
        db.prepare("SELECT id FROM webhook_events WHERE id=?").get(eventId)
      ) {
        db.exec("ROLLBACK");
        return { duplicate: true };
      }
      const o = getOrder(attempt.orderId);
      if (!o) throw Error("Order not found.");
      let newlyPaid = false;
      if (o.paymentStatus === "Paid" || o.paymentStatus === "PaidNeedsReview") {
        if (o.providerPaymentId && o.providerPaymentId !== paymentId)
          throw Error("Additional payment needs review.");
      } else {
        newlyPaid = o.status !== "Cancelled";
        o.paymentStatus = o.status === "Cancelled" ? "PaidNeedsReview" : "Paid";
        if (o.status !== "Cancelled") o.status = "Confirmed";
        o.providerPaymentId = paymentId;
        db.prepare("UPDATE orders SET data=? WHERE id=?").run(
          JSON.stringify(o),
          o.id,
        );
      }
      attempt.status = "captured";
      attempt.paymentId = paymentId;
      saveAttempt(attempt);
      if (eventId)
        db.prepare("INSERT INTO webhook_events VALUES(?)").run(eventId);
      db.exec("COMMIT");
      if (newlyPaid) onPaid?.(o);
      return o;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  /** The signed-in owner, or for a guest order whoever holds its guest key. */
  const owns = (o, user, body) =>
    user
      ? o.customerId === user.id
      : !o.customerId &&
        !!o.guestKeyHash &&
        typeof body.guestKey === "string" &&
        createHash("sha256").update(body.guestKey).digest("hex") === o.guestKeyHash;
  const forCustomer = ({ guestKeyHash, ...rest }) => rest;
  return {
    publicOptions,
    async handle({ p, method, body, raw, req, user, reply, fail }) {
      if (p === "/payments/options" && method === "GET") {
        reply(200, publicOptions());
        return true;
      }
      if (p === "/admin/payments" && method === "GET") {
        reply(200, sanitizedConfig(read(), liveAllowed));
        return true;
      }
      if (p === "/admin/payments" && method === "PUT") {
        try {
          const current = read();
          const c = mergePaymentConfig(current, body, liveAllowed);
          // Changing saved live keys could strand a customer's unfinished real payment.
          // Adding live keys for the first time can't, and test payments move no money.
          const replacesLiveKeys = Object.entries(
            credentials(current, "live"),
          ).some(([k, v]) => v && v !== credentials(c, "live")[k]);
          if (
            replacesLiveKeys &&
            db
              .prepare("SELECT data FROM payment_attempts")
              .all()
              .map((r) => unseal(r.data, key))
              .some((a) => a.mode !== "test" && a.status !== "captured")
          )
            return (
              fail(
                409,
                "Some live payments are unfinished, so the saved live keys can't be changed or removed yet. Check those orders in Razorpay first.",
              ),
              true
            );
          db.prepare(
            "INSERT INTO integrations VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
          ).run(seal(c, key));
          audit(user.id, "payment_configuration_updated");
          reply(200, sanitizedConfig(c, liveAllowed));
        } catch (e) {
          fail(400, e.message);
        }
        return true;
      }
      if (p === "/admin/payments/test-connection" && method === "POST") {
        try {
          const c = read();
          const creds = credentials(c);
          if (!creds.keyId || !creds.keySecret)
            throw Error("Save credentials first.");
          await razorpayRequest(creds, "/orders?count=1");
          audit(user.id, "payment_connection_checked");
          reply(200, {
            message:
              "Credentials accepted by Razorpay. No payment was created.",
          });
        } catch (e) {
          fail(400, e.message);
        }
        return true;
      }
      if (p === "/admin/payments/audit" && method === "GET") {
        reply(
          200,
          db
            .prepare(
              "SELECT actor,event,created_at FROM payment_audit ORDER BY id DESC LIMIT 50",
            )
            .all(),
        );
        return true;
      }
      if (p === "/payments/create" && method === "POST") {
        if (!publicOptions().enabled)
          return (fail(503, "Razorpay is disabled or not configured."), true);
        if (
          typeof body.orderId !== "string" ||
          !/^[0-9a-f-]{36}$/i.test(body.orderId)
        )
          return (fail(400, "Valid order ID required."), true);
        const o = getOrder(body.orderId);
        if (!o || !owns(o, user, body))
          return (fail(404, "Order not found."), true);
        if (
          o.paymentMode !== "razorpay" ||
          o.paymentStatus === "Paid" ||
          o.status === "Cancelled"
        )
          return (fail(409, "Order is not payable."), true);
        const problem = orderProblem?.(o);
        if (problem)
          return (fail(409, problem + " Please place a new order."), true);
        const c = read();
        if (!publicOptions().enabled || c.mode !== o.gatewayMode)
          return (
            fail(
              409,
              "Payment configuration changed or is disabled. Contact support.",
            ),
            true
          );
        let a = getAttempt(o.id);
        if (a && !a.providerOrderId)
          return (
            fail(
              409,
              "A payment creation attempt is unresolved. Ask the store to reconcile it in Razorpay before retrying.",
            ),
            true
          );
        if (!a) {
          a = {
            orderId: o.id,
            amount: Math.round(o.total * 100),
            mode: o.gatewayMode,
            credentials: credentials(c),
            status: "creating",
          };
          saveAttempt(a);
          try {
            const remote = await razorpayRequest(a.credentials, "/orders", {
              method: "POST",
              body: { amount: a.amount, currency: "INR", receipt: o.id },
            });
            if (
              !/^order_[A-Za-z0-9]+$/.test(remote.id) ||
              remote.amount !== a.amount ||
              remote.currency !== "INR"
            )
              throw Error("Unexpected Razorpay order response.");
            a.providerOrderId = remote.id;
            a.status = "created";
            saveAttempt(a);
          } catch (e) {
            return (
              fail(
                502,
                "Razorpay order creation did not complete. Contact support to reconcile before retrying.",
              ),
              true
            );
          }
        }
        reply(200, {
          keyId: a.credentials.keyId,
          providerOrderId: a.providerOrderId,
          amount: a.amount,
          currency: "INR",
          mode: a.mode,
        });
        return true;
      }
      if (p === "/payments/verify" && method === "POST") {
        if (typeof body.orderId !== "string")
          return (fail(400, "Order ID required."), true);
        const o = getOrder(body.orderId),
          a = getAttempt(body.orderId);
        if (!o || !owns(o, user, body) || !a?.providerOrderId)
          return (fail(404, "Payment attempt not found."), true);
        if (
          body.razorpay_order_id !== a.providerOrderId ||
          !validSignature(
            a.providerOrderId + "|" + body.razorpay_payment_id,
            a.credentials.keySecret,
            body.razorpay_signature,
          )
        )
          return (fail(400, "Invalid payment signature."), true);
        try {
          await fetchCaptured(a, body.razorpay_payment_id);
          reply(200, forCustomer(markCaptured(a, body.razorpay_payment_id)));
        } catch (e) {
          fail(409, e.message);
        }
        return true;
      }
      if (p === "/payments/webhook" && method === "POST") {
        const c = read();
        const modes = ["test", "live"].filter(
          (m) =>
            c[m + "WebhookSecret"] &&
            validSignature(
              raw,
              c[m + "WebhookSecret"],
              req.headers["x-razorpay-signature"],
            ),
        );
        if (!modes.length)
          return (fail(400, "Invalid webhook signature."), true);
        const eventId = req.headers["x-razorpay-event-id"];
        if (typeof eventId !== "string" || !eventId || eventId.length > 200)
          return (fail(400, "Webhook event ID required."), true);
        if (db.prepare("SELECT id FROM webhook_events WHERE id=?").get(eventId))
          return (reply(200, { duplicate: true }), true);
        if (body.event !== "payment.captured")
          return (reply(200, { ignored: true }), true);
        const payment = body.payload?.payment?.entity;
        const row = payment?.order_id
          ? db
              .prepare(
                "SELECT order_id FROM payment_attempts WHERE provider_id=?",
              )
              .get(payment.order_id)
          : null;
        const a = row ? getAttempt(row.order_id) : null;
        if (!a || !modes.includes(a.mode))
          return (fail(400, "Unknown payment order or environment."), true);
        try {
          await fetchCaptured(a, payment.id);
          reply(200, markCaptured(a, payment.id, eventId));
        } catch (e) {
          fail(409, e.message);
        }
        return true;
      }
      return false;
    },
  };
}
