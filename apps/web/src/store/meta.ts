/**
 * Meta Pixel in the browser, plus its Conversions API twin on the server (POST /api/track).
 * Nothing loads or is sent until the store has a Pixel ID and the shopper accepted ads cookies.
 * Each event carries one event id for both copies, so Meta counts it once.
 */
import { useSyncExternalStore } from "react";
import { api, send } from "../lib";
import { createRequestId } from "../request-id";

type Consent = "granted" | "denied" | null;
type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[];
  push: unknown;
  loaded: boolean;
  version: string;
};
declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

const CONSENT_KEY = "zouba-ads-consent";
let pixelId = "";
let ready: Promise<void> | null = null;
let consent: Consent = (() => {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === "granted" || v === "denied" ? v : null;
  } catch {
    return null;
  }
})();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Fetches the store's Pixel ID once. Events wait for it. */
export function initMeta() {
  ready ??= api<{ pixelId: string }>("/marketing/config")
    .then((c) => {
      pixelId = /^\d{5,20}$/.test(c.pixelId) ? c.pixelId : "";
      notify();
    })
    .catch(() => {});
  return ready;
}

/** Meta's standard loader: queue calls until fbevents.js arrives, then init the pixel. */
function loadPixel() {
  if (window.fbq || !pixelId) return;
  const fbq = function (...args: unknown[]) {
    fbq.callMethod ? fbq.callMethod(...args) : fbq.queue.push(args);
  } as Fbq;
  fbq.queue = [];
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  window.fbq = fbq;
  window._fbq ??= fbq;
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);
  fbq("init", pixelId);
}

const measuring = () => !!pixelId && consent === "granted";

export function setAdsConsent(value: "granted" | "denied") {
  consent = value;
  try {
    localStorage.setItem(CONSENT_KEY, value);
  } catch {}
  notify();
  if (value === "granted") track("PageView");
}

/** The shopper's choice, and whether the store measures ads at all (no Pixel ID: no banner). */
export function useAdsConsent() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => (pixelId ? consent ?? "ask" : "off"),
  );
}

/** True when an order should carry the shopper's consent, so the server reports the purchase. */
export const adsConsentGiven = () => measuring();

type Custom = { value?: number; currency?: "INR"; content_ids?: string[]; content_type?: "product"; num_items?: number };
/** When each event was last sent, to drop an identical repeat (e.g. a double render). */
const recent = new Map<string, number>();
/**
 * Reports an event to the Pixel and (except Purchase, which the server sends itself)
 * to our Conversions API endpoint, both with the same event id.
 */
export function track(name: string, custom: Custom = {}, eventId = createRequestId()) {
  const key = name + "|" + (custom.content_ids || []).join(",") + "|" + location.hash;
  void initMeta().then(() => {
    if (!measuring()) return;
    // The same event for the same items twice within 2 s is one action.
    const now = Date.now();
    if (name !== "Purchase" && now - (recent.get(key) || 0) < 2000) return;
    recent.set(key, now);
    loadPixel();
    const data = custom.value !== undefined ? { currency: "INR", ...custom } : custom;
    window.fbq?.("track", name, data, { eventID: eventId });
    if (name !== "Purchase")
      api("/track", send("POST", { event: name, eventId, url: location.href, consent: true, custom: data })).catch(
        () => {},
      );
  });
}
