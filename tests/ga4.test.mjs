import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { generateKeyPairSync, randomBytes, createVerify } from "node:crypto";
import { REPORTS, createAnalytics, ranges } from "../tools/ga4.mjs";

const NOW = Date.parse("2026-12-13T10:00:00Z");
const fresh = (fetcher) => createAnalytics(new DatabaseSync(":memory:"), randomBytes(32), { fetcher, now: () => NOW, log: () => {} });
const week = { start: "2026-12-06", end: "2026-12-12" };

test("date ranges and comparison periods", () => {
  assert.deepEqual(ranges({ ...week, compare: "previous" }).compare, { start: "2026-11-29", end: "2026-12-05" });
  assert.deepEqual(ranges({ ...week, compare: "year" }).compare, { start: "2025-12-06", end: "2025-12-12" });
  assert.equal(ranges({ ...week, compare: "none" }).compare, null);
  assert.throws(() => ranges({ start: "2026-12-12", end: "2026-12-01" }), /before/);
  assert.throws(() => ranges({ start: "x", end: "2026-12-01" }), /valid/);
  assert.throws(() => ranges({ start: "2020-01-01", end: "2026-12-01" }), /two years/);
});

test("demo data: every report fills, totals add up and ratios are sane", async () => {
  const a = fresh(async () => assert.fail("demo never calls Google"));
  for (const name of Object.keys(REPORTS)) {
    const r = await a.report(name, { ...week, compare: "previous" });
    assert.equal(r.source, "demo");
    for (const [id, q] of Object.entries(r.queries)) assert.ok(q.rows.length > 0, `${name}.${id} has rows`);
  }
  const o = (await a.report("overview", { ...week, compare: "previous" })).queries;
  const ch = o.channels;
  const sessions = ch.metrics.indexOf("sessions");
  const sum = ch.rows.reduce((n, r) => n + r.m[sessions], 0);
  assert.ok(Math.abs(sum - ch.totals[sessions]) <= ch.rows.length, "channel sessions add up to the total");
  const rate = o.kpis.metrics.indexOf("engagementRate");
  assert.ok(o.kpis.rows[0].m[rate] > 0.3 && o.kpis.rows[0].m[rate] < 1);
  assert.ok(o.kpis.rows[0].c, "comparison values are attached");
  assert.equal(o.trend.rows.length, 7);
  assert.equal(o.trend.rows[0].cd, "20261129", "day 1 lines up with day 1 of the previous period");
  const f = (await a.report("monetization", week)).queries.funnel;
  assert.deepEqual(new Set(f.rows.map((r) => r.d[0])), new Set(["view_item", "add_to_cart", "begin_checkout", "add_payment_info", "purchase"]));
  const rt = (await a.report("realtime", {})).queries.minutes;
  assert.equal(rt.rows.length, 30);
  await assert.rejects(a.report("nope", week), /Unknown report/);
});

test("settings: validated, and the service account key is write-only", () => {
  const a = fresh();
  assert.throws(() => a.save({ propertyId: "G-ABC123" }), /property ID is a number/);
  assert.throws(() => a.save({ propertyId: "412345678", serviceAccountJson: "{}" }), /service account key/);
  assert.throws(() => a.save({ propertyId: "412345678", serviceAccountJson: "nope" }), /JSON/);
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" });
  const v = a.save({ propertyId: "412345678", serviceAccountJson: JSON.stringify({ type: "service_account", client_email: "zouba@proj.iam.gserviceaccount.com", private_key: pem }) });
  assert.deepEqual(v, { propertyId: "412345678", serviceAccountEmail: "zouba@proj.iam.gserviceaccount.com", keyConfigured: true, connected: true, lastSync: null, lastError: "" });
  assert.ok(!JSON.stringify(v).includes("PRIVATE"));
  assert.equal(a.save({ propertyId: "412345678" }).keyConfigured, true, "blank keeps the key");
  assert.equal(a.save({ propertyId: "412345678", clearKey: true }).connected, false);
});

test("live GA4: signs in as the service account, asks for the report, caches it", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, body: init.body });
    if (url.includes("oauth2")) {
      const assertion = new URLSearchParams(init.body).get("assertion");
      const [h, c, s] = assertion.split(".");
      assert.ok(createVerify("RSA-SHA256").update(h + "." + c).verify(publicKey, Buffer.from(s, "base64url")), "assertion signed with the key");
      assert.equal(JSON.parse(Buffer.from(c, "base64url")).scope, "https://www.googleapis.com/auth/analytics.readonly");
      return Response.json({ access_token: "ya29.test", expires_in: 3600 });
    }
    assert.equal(init.headers.Authorization, "Bearer ya29.test");
    const body = JSON.parse(init.body);
    const prev = body.dateRanges[0].startDate === "2026-11-29";
    if (url.endsWith(":runReport") && body.dimensions[0]?.name === "sessionDefaultChannelGroup")
      return Response.json({
        rows: [{ dimensionValues: [{ value: "Direct" }], metricValues: body.metrics.map(() => ({ value: prev ? "5" : "10" })) }],
        totals: [{ metricValues: body.metrics.map(() => ({ value: prev ? "5" : "10" })) }],
        rowCount: 1,
      });
    return Response.json({ rows: [], rowCount: 0 });
  };
  const a = fresh(fetcher);
  a.save({ propertyId: "412345678", serviceAccountJson: JSON.stringify({ type: "service_account", client_email: "z@p.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) }) });
  const r = await a.report("traffic-acquisition", { ...week, compare: "previous" });
  assert.equal(r.source, "ga4");
  assert.ok(calls.some((c) => c.url === "https://analyticsdata.googleapis.com/v1beta/properties/412345678:runReport"));
  assert.equal(calls.filter((c) => c.url.includes("oauth2")).length, 1, "token reused");
  assert.deepEqual(r.queries.channels.rows[0], { d: ["Direct"], m: [10, 10, 10, 10, 10, 10, 10], c: [5, 5, 5, 5, 5, 5, 5] });
  const n = calls.length;
  await a.report("traffic-acquisition", { ...week, compare: "previous" });
  assert.equal(calls.length, n, "second request served from cache");
  assert.ok(a.adminView().lastSync);
});

test("live GA4 errors are explained, not replaced with demo data", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const a = fresh(async (url) =>
    url.includes("oauth2")
      ? Response.json({ access_token: "t", expires_in: 3600 })
      : Response.json({ error: { message: "User does not have sufficient permissions", status: "PERMISSION_DENIED" } }, { status: 403 }),
  );
  a.save({ propertyId: "412345678", serviceAccountJson: JSON.stringify({ type: "service_account", client_email: "z@p.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) }) });
  await assert.rejects(a.report("overview", week), /add z@p.iam.gserviceaccount.com as a Viewer/);
  assert.match(a.adminView().lastError, /Viewer/);
});
