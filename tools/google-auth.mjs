/**
 * "Sign in with Google": checks a Google ID token (a JWT from Google Identity Services)
 * against Google's published signing keys, with Node built-ins only.
 * Accepted only when it is signed by Google, issued for this store's client ID, unexpired,
 * and its email address is verified by Google.
 */
import { createPublicKey, createVerify } from "node:crypto";

/** A Google OAuth web client ID, e.g. 1234567890-abc123def456.apps.googleusercontent.com */
export const googleClientIdRe = /^\d{5,30}-[a-z0-9]{8,64}\.apps\.googleusercontent\.com$/;
const ISSUERS = ["accounts.google.com", "https://accounts.google.com"];
const SKEW = 60_000;

const part = (s) => JSON.parse(Buffer.from(s, "base64url").toString("utf8"));

export function createGoogleVerifier({
  certsUrl = "https://www.googleapis.com/oauth2/v3/certs",
  fetcher = fetch,
  now = () => Date.now(),
} = {}) {
  let keys = new Map(),
    until = 0;
  async function load() {
    const r = await fetcher(certsUrl, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw Error("Google's signing keys could not be loaded.");
    const body = await r.json();
    // Google says how long its keys may be cached; keep them at most a day.
    const age = Number(/max-age=(\d+)/.exec(r.headers.get("cache-control") || "")?.[1] || 3600);
    keys = new Map(
      (body.keys || [])
        .filter((k) => k.kty === "RSA" && k.kid)
        .map((k) => [k.kid, createPublicKey({ key: k, format: "jwk" })]),
    );
    until = now() + Math.min(age, 86400) * 1000;
  }
  /** Returns { sub, email, name } or throws. */
  return async function verify(token, clientId) {
    if (!clientId) throw Error("Google sign-in is not set up.");
    const t = String(token || "");
    const parts = t.split(".");
    if (t.length > 4096 || parts.length !== 3) throw Error("Malformed token.");
    let header, claims;
    try {
      header = part(parts[0]);
      claims = part(parts[1]);
    } catch {
      throw Error("Malformed token.");
    }
    if (header.alg !== "RS256") throw Error("Unexpected token algorithm.");
    if (!keys.has(header.kid) || now() > until) await load();
    // Google rotates keys: an unknown key id may be new, so refresh once.
    let key = keys.get(header.kid);
    if (!key) {
      await load();
      key = keys.get(header.kid);
    }
    if (!key) throw Error("Unknown signing key.");
    const signed = createVerify("RSA-SHA256")
      .update(parts[0] + "." + parts[1])
      .verify(key, Buffer.from(parts[2], "base64url"));
    if (!signed) throw Error("Bad signature.");
    if (!ISSUERS.includes(claims.iss)) throw Error("Wrong issuer.");
    if (claims.aud !== clientId) throw Error("Token is for another app.");
    if (!(claims.exp * 1000 > now() - SKEW)) throw Error("Token expired.");
    if (claims.iat && claims.iat * 1000 > now() + SKEW) throw Error("Token issued in the future.");
    if (claims.email_verified !== true && claims.email_verified !== "true") throw Error("Email not verified by Google.");
    const email = String(claims.email || "").trim().toLowerCase();
    if (!email || email.length > 254 || !claims.sub) throw Error("Token has no email.");
    const name = String(claims.name || "").trim().slice(0, 100) || email.split("@")[0];
    return { sub: String(claims.sub), email, name };
  };
}
