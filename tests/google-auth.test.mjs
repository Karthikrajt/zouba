import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createSign } from "node:crypto";
import { createGoogleVerifier, googleClientIdRe } from "../tools/google-auth.mjs";

const CLIENT = "1234567890-abcdefgh12345678.apps.googleusercontent.com";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const now = 1_800_000_000_000;
function sign(claims, { key = privateKey, kid = "k1", alg = "RS256" } = {}) {
  const head = b64({ alg, kid, typ: "JWT" }) + "." + b64(claims);
  return head + "." + createSign("RSA-SHA256").update(head).sign(key).toString("base64url");
}
const good = {
  iss: "https://accounts.google.com",
  aud: CLIENT,
  sub: "1100220033",
  email: "Shopper@Gmail.com",
  email_verified: true,
  name: "Asha Shopper",
  iat: now / 1000 - 10,
  exp: now / 1000 + 3600,
};
let fetches = 0;
const verify = createGoogleVerifier({
  now: () => now,
  fetcher: async () => {
    fetches++;
    return new Response(JSON.stringify({ keys: [jwk] }), { headers: { "cache-control": "public, max-age=1000" } });
  },
});

test("client id format", () => {
  assert.ok(googleClientIdRe.test(CLIENT));
  assert.ok(!googleClientIdRe.test("abc.apps.googleusercontent.com"));
  assert.ok(!googleClientIdRe.test(CLIENT + ".evil.com"));
});

test("a valid Google token gives the verified profile; keys are cached", async () => {
  assert.deepEqual(await verify(sign(good), CLIENT), { sub: "1100220033", email: "shopper@gmail.com", name: "Asha Shopper" });
  await verify(sign(good), CLIENT);
  assert.equal(fetches, 1);
});

test("forged, foreign, expired and unverified tokens are refused", async () => {
  const bad = async (token, re) => assert.rejects(verify(token, CLIENT), re);
  await bad(sign(good, { key: other.privateKey }), /signature/);
  await bad(sign({ ...good, aud: "999-x.apps.googleusercontent.com" }), /another app/);
  await bad(sign({ ...good, iss: "https://evil.example" }), /issuer/);
  await bad(sign({ ...good, exp: now / 1000 - 120 }), /expired/);
  await bad(sign({ ...good, email_verified: false }), /not verified/);
  await bad(sign(good, { alg: "none" }), /algorithm/);
  await bad(sign(good, { kid: "unknown" }), /Unknown signing key/);
  await bad("not-a-token", /Malformed/);
  // Tampered claims break the signature.
  const [h, , s] = sign(good).split(".");
  await bad([h, b64({ ...good, email: "admin@zouba.in" }), s].join("."), /signature/);
  await assert.rejects(verify(sign(good), ""), /not set up/);
});
