import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  seal,
  unseal,
  validSignature,
  paymentDefaults,
  mergePaymentConfig,
  fetchCaptured,
} from "../tools/payment-core.mjs";
import { createPayments, loadConfigKey } from "../tools/payment-routes.mjs";
const sig = (body, secret) =>
  createHmac("sha256", secret).update(body).digest("hex");
const keySecret = "synthetic-test-secret",
  webhookSecret = "synthetic-webhook-secret";
await test("credentials encrypt at rest; tampering and incorrect keys fail", () => {
  const key = randomBytes(32),
    encrypted = seal({ secret: keySecret }, key);
  assert.ok(!encrypted.includes(keySecret));
  assert.equal(unseal(encrypted, key).secret, keySecret);
  assert.throws(() => unseal(encrypted, randomBytes(32)));
  const parts = encrypted.split(".");
  parts[1] = Buffer.alloc(16).toString("base64");
  assert.throws(() => unseal(parts.join("."), key));
});
await test("signature comparison rejects forged, truncated and changed payloads", () => {
  const body = Buffer.from('{"event":"payment.captured","notes":"தமிழ்"}');
  assert.ok(validSignature(body, webhookSecret, sig(body, webhookSecret)));
  assert.ok(!validSignature(body, webhookSecret, "bad"));
  assert.ok(
    !validSignature(
      Buffer.concat([body, Buffer.from(" ")]),
      webhookSecret,
      sig(body, webhookSecret),
    ),
  );
});
await test("a key or secret on the wrong side is refused, naming the field", () => {
  const base = { enabled: false, codEnabled: false, mode: "test" };
  assert.throws(() => mergePaymentConfig(paymentDefaults, { ...base, liveKeyId: "rzp_test_UBchfs" }), /Live Key ID: that is a test key/);
  assert.throws(() => mergePaymentConfig(paymentDefaults, { ...base, testKeyId: "rzp_live_abc" }), /Test Key ID: that is a live key/);
  assert.throws(
    () => mergePaymentConfig(paymentDefaults, { ...base, testKeyId: "rzp_test_a", testKeySecret: "s1", liveKeySecret: "s1" }),
    /Live key secret: it is the same as the test one/,
  );
  assert.throws(
    () => mergePaymentConfig(paymentDefaults, { ...base, testWebhookSecret: "w1", liveWebhookSecret: "w1" }),
    /Live webhook signing secret/,
  );
  // A wrong key saved earlier can be cleared, which fixes the configuration.
  const stuck = { ...paymentDefaults, liveKeyId: "rzp_test_UBchfs", liveKeySecret: "s1", testKeySecret: "s1" };
  assert.throws(() => mergePaymentConfig(stuck, base), /Live Key ID/);
  const fixed = mergePaymentConfig(stuck, { ...base, clearLiveKeyId: true, clearLiveKeySecret: true, clearLiveWebhookSecret: true });
  assert.equal(fixed.liveKeyId, "");
  assert.equal(fixed.liveKeySecret, "");
});
await test("test/live keys and incomplete or unapproved activation fail closed", () => {
  assert.throws(() =>
    mergePaymentConfig(paymentDefaults, {
      enabled: true,
      codEnabled: false,
      mode: "test",
    }),
  );
  assert.throws(() =>
    mergePaymentConfig(paymentDefaults, {
      enabled: false,
      codEnabled: false,
      mode: "live",
    }),
  );
  assert.throws(() =>
    mergePaymentConfig(paymentDefaults, {
      enabled: false,
      codEnabled: false,
      mode: "test",
      testKeyId: "rzp_live_wrong",
    }),
  );
  const current = {
    ...paymentDefaults,
    testKeyId: "rzp_test_fixture",
    testKeySecret: keySecret,
    testWebhookSecret: webhookSecret,
  };
  assert.equal(
    mergePaymentConfig(current, {
      enabled: true,
      codEnabled: true,
      mode: "test",
      testKeySecret: "",
    }).testKeySecret,
    keySecret,
  );
  assert.equal(
    mergePaymentConfig(current, {
      enabled: false,
      codEnabled: false,
      mode: "test",
      clearTestKeySecret: true,
    }).testKeySecret,
    "",
  );
});
const root = mkdtempSync(path.join(tmpdir(), "zouba-payments-"));
mkdirSync(path.join(root, ".local"));
const db = new DatabaseSync(":memory:");
db.exec(
  "CREATE TABLE orders(id TEXT PRIMARY KEY,customer_id TEXT,request_id TEXT,data TEXT)",
);
const payment = createPayments(db, root);
const user = { id: "customer-fixture", role: "Customer" };
const admin = { id: "admin-fixture", role: "Admin" };
let fetchCalls = 0;
const originalFetch = globalThis.fetch;
let remoteStatus = "captured";
globalThis.fetch = async (url, options) => {
  fetchCalls++;
  assert.ok(url.startsWith("https://api.razorpay.com/v1/"));
  assert.ok(options.headers.Authorization.startsWith("Basic "));
  if (url.endsWith("/orders") && options.method === "POST") {
    const body = JSON.parse(options.body);
    assert.equal(body.amount, 89900);
    assert.equal(body.currency, "INR");
    return {
      ok: true,
      json: async () => ({
        id: "order_fixture",
        amount: 89900,
        currency: "INR",
      }),
    };
  }
  if (url.includes("/payments/"))
    return {
      ok: true,
      json: async () => ({
        id: "pay_fixture",
        order_id: "order_fixture",
        amount: 89900,
        currency: "INR",
        status: remoteStatus,
      }),
    };
  return { ok: true, json: async () => ({ items: [] }) };
};
async function req(p, body = {}, currentUser = admin, raw = "", headers = {}) {
  let result;
  const handled = await payment.handle({
    p,
    method: p.endsWith("/options") ? "GET" : "POST",
    body,
    user: currentUser,
    raw,
    req: { headers },
    reply: (status, data) => {
      result = { status, data };
    },
    fail: (status, error) => {
      result = { status, data: { error } };
    },
  });
  assert.ok(handled);
  return result;
}
async function config(method, body) {
  let result;
  await payment.handle({
    p: "/admin/payments",
    method,
    body,
    user: admin,
    req: { headers: {} },
    raw: "",
    reply: (status, data) => (result = { status, data }),
    fail: (status, error) => (result = { status, data: { error } }),
  });
  return result;
}
let orderId;
await test("admin settings preserve secrets while returning masked status only", async () => {
  const result = await config("PUT", {
    enabled: true,
    codEnabled: true,
    mode: "test",
    testKeyId: "rzp_test_fixture",
    testKeySecret: keySecret,
    testWebhookSecret: webhookSecret,
  });
  assert.equal(result.status, 200);
  assert.equal(result.data.testKeySecretConfigured, true);
  assert.ok(!JSON.stringify(result).includes(keySecret));
  assert.ok(!JSON.stringify(result).includes(webhookSecret));
  assert.ok(
    !db.prepare("SELECT data FROM integrations").get().data.includes(keySecret),
  );
  assert.equal(
    (
      await config("PUT", {
        enabled: true,
        codEnabled: true,
        mode: "test",
        testKeySecret: "",
      })
    ).status,
    200,
  );
  assert.ok(payment.publicOptions().enabled);
});
await test("payment creation uses saved amount and reuses provider order", async () => {
  orderId = randomUUID();
  const order = {
    id: orderId,
    customerId: user.id,
    total: 899,
    paymentMode: "razorpay",
    gatewayMode: "test",
    paymentStatus: "Unpaid",
    status: "PendingPayment",
  };
  db.prepare("INSERT INTO orders VALUES(?,?,?,?)").run(
    orderId,
    user.id,
    randomUUID(),
    JSON.stringify(order),
  );
  const before = fetchCalls;
  const first = await req("/payments/create", { orderId, amount: 1 }, user);
  assert.equal(first.status, 200);
  assert.equal(first.data.amount, 89900);
  assert.equal(first.data.providerOrderId, "order_fixture");
  assert.ok(!JSON.stringify(first).includes(keySecret));
  assert.equal((await req("/payments/create", { orderId }, user)).status, 200);
  assert.equal(fetchCalls, before + 1);
  assert.equal(
    (await req("/payments/create", { orderId }, { id: "other" })).status,
    404,
  );
});
await test("unfinished test payments never block key changes; unfinished live ones protect saved live keys", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "zouba-rotation-"));
  mkdirSync(path.join(root, ".local"));
  const db = new DatabaseSync(":memory:");
  const store = createPayments(db, root);
  const save = async (body) => {
    let result;
    await store.handle({
      p: "/admin/payments",
      method: "PUT",
      body: { enabled: false, codEnabled: true, mode: "test", ...body },
      user: admin,
      req: { headers: {} },
      raw: "",
      reply: (status, data) => (result = { status, data }),
      fail: (status, error) => (result = { status, data: { error } }),
    });
    return result;
  };
  const attempt = (orderId, mode, status) =>
    db
      .prepare("INSERT OR REPLACE INTO payment_attempts VALUES(?,?,?)")
      .run(orderId, "order_" + orderId, seal({ orderId, mode, status }, loadConfigKey(root)));
  const testKeys = { testKeyId: "rzp_test_a", testKeySecret: "ts", testWebhookSecret: "tw" };
  const liveKeys = { liveKeyId: "rzp_live_a", liveKeySecret: "ls", liveWebhookSecret: "lw" };
  assert.equal((await save(testKeys)).status, 200);
  attempt("t1", "test", "created");
  attempt("t2", "test", "creating");

  // First live keys, with the saved test secrets removed in the same save.
  const first = await save({ ...liveKeys, clearTestKeySecret: true, clearTestWebhookSecret: true });
  assert.equal(first.status, 200);
  assert.equal(first.data.liveKeySecretConfigured, true);
  assert.equal(first.data.testKeySecretConfigured, false);

  attempt("l1", "live", "created");
  for (const change of [{ liveKeySecret: "new" }, { liveWebhookSecret: "new" }, { clearLiveKeyId: true }]) {
    const r = await save(change);
    assert.equal(r.status, 409);
    assert.match(r.data.error, /live payments are unfinished/);
  }
  assert.equal((await save({})).status, 200);
  assert.equal((await save(liveKeys)).status, 200);
  assert.equal((await save(testKeys)).status, 200);

  attempt("l1", "live", "captured");
  assert.equal((await save({ liveKeySecret: "new" })).status, 200);
  db.close();
  rmSync(root, { recursive: true, force: true });
});
await test("forged callback and authorised-only payment never become paid", async () => {
  assert.equal(
    (
      await req(
        "/payments/verify",
        {
          orderId,
          razorpay_order_id: "order_fixture",
          razorpay_payment_id: "pay_fixture",
          razorpay_signature: "0".repeat(64),
        },
        user,
      )
    ).status,
    400,
  );
  remoteStatus = "authorized";
  const r = await req(
    "/payments/verify",
    {
      orderId,
      razorpay_order_id: "order_fixture",
      razorpay_payment_id: "pay_fixture",
      razorpay_signature: sig("order_fixture|pay_fixture", keySecret),
    },
    user,
  );
  assert.equal(r.status, 409);
  assert.equal(
    JSON.parse(
      db.prepare("SELECT data FROM orders WHERE id=?").get(orderId).data,
    ).paymentStatus,
    "Unpaid",
  );
  remoteStatus = "captured";
});
await test("valid callback verifies provider capture and marks order paid", async () => {
  const r = await req(
    "/payments/verify",
    {
      orderId,
      razorpay_order_id: "order_fixture",
      razorpay_payment_id: "pay_fixture",
      razorpay_signature: sig("order_fixture|pay_fixture", keySecret),
    },
    user,
  );
  assert.equal(r.status, 200);
  assert.equal(r.data.paymentStatus, "Paid");
  assert.equal(r.data.status, "Confirmed");
});
await test("raw webhook signature and event deduplication protect confirmation", async () => {
  const raw = Buffer.from(
    JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: { entity: { id: "pay_fixture", order_id: "order_fixture" } },
      },
    }),
  );
  assert.equal(
    (
      await req("/payments/webhook", JSON.parse(raw), null, raw, {
        "x-razorpay-signature": "0".repeat(64),
        "x-razorpay-event-id": "evt_1",
      })
    ).status,
    400,
  );
  const headers = {
    "x-razorpay-signature": sig(raw, webhookSecret),
    "x-razorpay-event-id": "evt_1",
  };
  assert.equal(
    (await req("/payments/webhook", JSON.parse(raw), null, raw, headers))
      .status,
    200,
  );
  const before = fetchCalls;
  const repeat = await req(
    "/payments/webhook",
    JSON.parse(raw),
    null,
    raw,
    headers,
  );
  assert.equal(repeat.data.duplicate, true);
  assert.equal(fetchCalls, before);
});
await test("provider amount, currency and order mismatch are rejected", async () => {
  const attempt = {
    providerOrderId: "order_expected",
    amount: 10000,
    credentials: { keyId: "rzp_test_fixture", keySecret },
  };
  for (const response of [
    {
      order_id: "order_wrong",
      amount: 10000,
      currency: "INR",
      status: "captured",
    },
    {
      order_id: "order_expected",
      amount: 1,
      currency: "INR",
      status: "captured",
    },
    {
      order_id: "order_expected",
      amount: 10000,
      currency: "USD",
      status: "captured",
    },
  ])
    await assert.rejects(
      fetchCaptured(attempt, "pay_fixture", async () => ({
        ok: true,
        json: async () => response,
      })),
    );
});
globalThis.fetch = originalFetch;
db.close();
rmSync(root, { recursive: true, force: true });
