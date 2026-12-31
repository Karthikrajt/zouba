import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { cleanText, createShipping, shipmentStage } from "../tools/delhivery.mjs";

/** A store with one paid order and a stand-in for Delhivery that answers per path. */
function setup({ order = {}, config = {} } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE orders(id TEXT PRIMARY KEY,customer_id TEXT,request_id TEXT,data TEXT NOT NULL)");
  const id = randomUUID();
  const o = {
    id, name: "Asha & Co", phone: "9876543210", address: "12; Test #4 Street", city: "Chennai",
    state: "Tamil Nadu", pin: "600001", items: [{ productId: 1, name: "Jhumka", quantity: 2, unitPrice: 500 }],
    subtotal: 1000, discount: 100, shipping: 0, total: 900, status: "Confirmed", paymentMode: "razorpay",
    paymentStatus: "Paid", gatewayMode: "live", createdAt: "2026-12-30T10:00:00.000Z", ...order,
  };
  db.prepare("INSERT INTO orders VALUES(?,?,?,?)").run(id, "guest", randomUUID(), JSON.stringify(o));
  const calls = [];
  const answers = {
    "/api/cmu/create.json": () => ({ success: true, packages: [{ status: "Success", waybill: "1234567890123", refnum: "x" }] }),
    "/api/v1/packages/json/": () => ({ Error: "No such waybill or Order Id found" }),
    "/api/p/edit": () => ({ status: true, waybill: "1234567890123" }),
    "/api/p/packing_slip": () => ({ packages: [{ wbn: "1234567890123", pdf_download_link: "https://files.example/label.pdf" }] }),
    "/fm/request/new/": () => ({ pickup_id: 77 }),
    "/c/api/pin-codes/json/": (u) => ({ delivery_codes: [{ postal_code: { pin: Number(u.searchParams.get("filter_codes")), pre_paid: "Y", cod: "N", remarks: "" } }] }),
  };
  const fetcher = async (url, init) => {
    const form = init.headers["Content-Type"]?.includes("urlencoded");
    calls.push({ url, init, body: init.body && (form ? JSON.parse(new URLSearchParams(init.body).get("data")) : JSON.parse(init.body)) });
    const a = await answers[url.pathname](url);
    return a instanceof Response ? a : Response.json(a);
  };
  const s = createShipping(db, randomBytes(32), { fetcher, log: () => {} });
  const http = async (p, method = "GET", body = {}) => {
    const out = {};
    const handled = await s.handle({
      p, method, body, user: { id: "a1", email: "admin@example.test" },
      reply: (status, data) => Object.assign(out, { status, data }),
      fail: (status, error) => Object.assign(out, { status, data: { error } }),
      res: { writeHead: (status, headers) => Object.assign(out, { status, headers }), end: (text) => (out.text = text) },
      publicOrder: (x) => x,
    });
    return { handled, ...out };
  };
  const settings = {
    enabled: true, mode: "live", liveToken: "live-token-123", testToken: "", pickupLocation: "ZOUBA Chennai",
    gstin: "", hsn: "7117", weight: 200, length: 15, width: 12, height: 5, ...config,
  };
  const row = () => JSON.parse(db.prepare("SELECT data FROM orders WHERE id=?").get(id).data);
  const parcel = { weight: 250, length: 15, width: 12, height: 5 };
  const book = (extra) => http(`/admin/orders/${id}/shipment`, "POST", { ...parcel, ...extra });
  const act = (name) => http(`/admin/orders/${id}/shipment/${name}`, name === "label" ? "GET" : "POST");
  const tracked = (Status, StatusType) => () => ({ ShipmentData: [{ Shipment: { AWB: 1234567890123, Status: { Status, StatusType, StatusLocation: "Chennai_Hub" } } }] });
  return { db, id, s, http, settings, answers, calls, row, book, act, tracked, save: () => http("/admin/shipping", "PUT", settings) };
}

test("settings: tokens are write-only, encrypted and required before switching on", async () => {
  const t = setup();
  assert.equal((await t.http("/admin/shipping", "PUT", { ...t.settings, liveToken: "" })).status, 400);
  const saved = await t.save();
  assert.equal(saved.status, 200);
  assert.ok(saved.data.ready && saved.data.liveTokenConfigured && !saved.data.testTokenConfigured);
  assert.ok(!JSON.stringify(saved.data).includes("live-token-123"));
  assert.ok(!t.db.prepare("SELECT data FROM shipping").get().data.includes("live-token-123"));
  // Blank keeps the token; clearing it can't leave Delhivery switched on without one.
  assert.ok((await t.http("/admin/shipping", "PUT", { ...t.settings, liveToken: "" })).data.liveTokenConfigured);
  assert.equal((await t.http("/admin/shipping", "PUT", { ...t.settings, liveToken: "", clearLiveToken: true })).status, 400);
  assert.equal((await t.http("/admin/shipping", "PUT", { ...t.settings, gstin: "123" })).status, 400);
  assert.equal((await t.http("/admin/other")).handled, false);
});

test("booking sends the discounted total and safe text, once", async () => {
  const t = setup();
  assert.equal((await t.book()).status, 409); // not set up yet
  await t.save();
  assert.equal((await t.book({ weight: 0 })).status, 400);
  const [a, b] = await Promise.all([t.book(), t.book()]);
  assert.deepEqual([a.status, b.status], [200, 409]);
  assert.equal(t.calls.length, 1);
  const { url, init, body } = t.calls[0];
  assert.equal(url.origin, "https://track.delhivery.com");
  assert.equal(init.headers.Authorization, "Token live-token-123");
  assert.equal(body.pickup_location.name, "ZOUBA Chennai");
  const [p] = body.shipments;
  assert.equal(p.total_amount, "900");
  assert.equal(p.payment_mode, "Prepaid");
  assert.equal(p.weight, "250");
  assert.equal(p.name, "Asha Co");
  assert.equal(p.add, "12 Test 4 Street");
  assert.equal(t.row().shipment.waybill, "1234567890123");
  assert.equal(t.row().status, "Processing");
  assert.equal((await t.book()).status, 409);
});

test("a refused booking shows Delhivery's reason and can be retried", async () => {
  const t = setup();
  await t.save();
  t.answers["/api/cmu/create.json"] = () => ({ success: false, packages: [{ status: "Fail", waybill: "", remarks: ["ClientWarehouse matching query does not exist."] }] });
  const r = await t.book();
  assert.equal(r.status, 502);
  assert.match(r.data.error, /ClientWarehouse matching query/);
  assert.ok(!t.row().shipment && !t.row().booking);
  t.answers["/api/cmu/create.json"] = () => new Response("no", { status: 401 });
  assert.match((await t.book()).data.error, /refused the API token/);
});

test("an unclear booking is looked up before it is ever booked again", async () => {
  const t = setup();
  await t.save();
  t.answers["/api/cmu/create.json"] = () => { throw new Error("timeout"); };
  assert.equal((await t.book()).status, 502);
  assert.ok(t.row().booking);
  // Too soon to conclude that it was never booked.
  assert.equal((await t.act("refresh")).status, 409);
  t.answers["/api/v1/packages/json/"] = t.tracked("Manifested", "UD");
  const before = t.calls.length;
  assert.equal((await t.book()).status, 200);
  assert.deepEqual(t.calls.slice(before).map((c) => c.url.pathname), ["/api/v1/packages/json/"]);
  assert.equal(t.row().shipment.waybill, "1234567890123");
  assert.ok(!t.row().booking);
});

test("unpaid, test-paid and cash orders are not shipped by accident", async () => {
  for (const order of [{ paymentStatus: "Unpaid", paymentMode: "manual" }, { gatewayMode: "test" }]) {
    const t = setup({ order });
    await t.save();
    assert.equal((await t.book()).status, 409);
    assert.equal(t.calls.length, 0);
    assert.equal((await t.book({ confirmUnpaid: true })).status, 200);
  }
  for (const order of [{ paymentStatus: "Unpaid", paymentMode: "cod" }, { status: "Cancelled" }, { status: "PendingPayment" }]) {
    const t = setup({ order });
    await t.save();
    assert.equal((await t.book({ confirmUnpaid: true })).status, 409);
    assert.equal(t.calls.length, 0);
  }
});

test("tracking moves the order forward, to delivered or returned", async () => {
  assert.equal(shipmentStage("In Transit", "RT"), "returning");
  assert.equal(shipmentStage("RTO", "DL"), "returned");
  assert.equal(shipmentStage("Something new", "UD"), null);
  assert.equal(cleanText("a & b\\c;"), "a b c");
  const steps = [
    ["Manifested", "UD", "Processing", "booked"],
    ["In Transit", "UD", "Shipped", "in_transit"],
    ["Dispatched", "UD", "Shipped", "out_for_delivery"],
    ["Mystery", "UD", "Shipped", "out_for_delivery"],
    ["Pending", "RT", "Shipped", "returning"],
    ["RTO", "DL", "Returned", "returned"],
  ];
  const t = setup();
  await t.save();
  await t.book();
  for (const [status, type, orderStatus, stage] of steps) {
    t.answers["/api/v1/packages/json/"] = t.tracked(status, type);
    assert.equal((await t.act("refresh")).status, 200);
    assert.equal(t.row().status, orderStatus, status);
    assert.equal(t.row().shipment.stage, stage, status);
  }
  const d = setup();
  await d.save();
  await d.book();
  d.answers["/api/v1/packages/json/"] = d.tracked("Delivered", "DL");
  await d.s.syncIfDue();
  assert.equal(d.row().status, "Delivered");
});

test("label, pickup and cancelling", async () => {
  const t = setup();
  await t.save();
  assert.equal((await t.http("/admin/shipping/pickup", "POST", { date: "2099-01-02", time: "14:00" })).status, 409);
  await t.book();
  const label = await t.act("label");
  assert.deepEqual([label.status, label.headers.Location], [302, "https://files.example/label.pdf"]);
  t.answers["/api/p/packing_slip"] = () => ({ packages: [] });
  assert.match((await t.act("label")).text, /isn't ready/);
  assert.equal((await t.http("/admin/shipping/pickup", "POST", { date: "2020-01-01", time: "14:00" })).status, 400);
  const p = await t.http("/admin/shipping/pickup", "POST", { date: "2099-01-02", time: "14:00" });
  assert.deepEqual(p.data, { id: "77", date: "2099-01-02", time: "14:00", parcels: 1 });
  assert.deepEqual(t.calls.at(-1).body, { pickup_date: "2099-01-02", pickup_time: "14:00:00", pickup_location: "ZOUBA Chennai", expected_package_count: 1 });
  t.answers["/api/p/edit"] = () => ({ status: false, remark: "Not allowed" });
  assert.match((await t.act("cancel")).data.error, /Not allowed/);
  assert.ok(t.row().shipment);
  t.answers["/api/p/edit"] = () => ({ status: true });
  assert.equal((await t.act("cancel")).status, 200);
  assert.ok(!t.row().shipment && t.row().pastShipments.length === 1);
  // A second booking needs its own reference at Delhivery.
  await t.book();
  assert.match(t.calls.at(-1).body.shipments[0].order, /-2$/);
  t.answers["/api/v1/packages/json/"] = t.tracked("In Transit", "UD");
  await t.act("refresh");
  assert.equal((await t.act("cancel")).status, 409);
});

test("PIN check answers from Delhivery, and never blocks sales when it can't", async () => {
  const t = setup();
  const open = { checked: false, serviceable: true };
  assert.deepEqual(await t.s.checkPin("600001"), open); // not set up
  assert.equal(t.calls.length, 0);
  await t.save();
  assert.deepEqual(await t.s.checkPin("600001"), { checked: true, serviceable: true });
  await t.s.checkPin("600001");
  assert.equal(t.calls.length, 1, "cached");
  const path = "/c/api/pin-codes/json/";
  t.answers[path] = () => ({ delivery_codes: [] });
  assert.deepEqual(await t.s.checkPin("999999"), { checked: true, serviceable: false });
  t.answers[path] = () => ({ delivery_codes: [{ postal_code: { pin: 600002, pre_paid: "Y", remarks: "Embargo" } }] });
  assert.equal((await t.s.checkPin("600002")).serviceable, false);
  for (const broken of [() => { throw new Error("down"); }, () => new Response("<html>", { status: 200 }), () => new Response("", { status: 401 })]) {
    t.answers[path] = broken;
    assert.deepEqual(await t.s.checkPin("600003"), open);
  }
});
