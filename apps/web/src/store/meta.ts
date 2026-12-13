/**
 * Measurement in the browser: the Meta Pixel (plus its Conversions API twin on the server,
 * POST /api/track) and Google Analytics 4. Nothing loads or is sent until the store has a
 * Pixel ID or a GA measurement ID and the shopper accepted cookies.
 * Each Meta event carries one event id for both copies, so Meta counts it once.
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
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const CONSENT_KEY = "zouba-ads-consent";
let pixelId = "";
let gaId = "";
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

/** Fetches the store's Pixel and Google Analytics IDs once. Events wait for them. */
export function initMeta() {
  ready ??= api<{ pixelId: string; gaId?: string }>("/marketing/config")
    .then((c) => {
      pixelId = /^\d{5,20}$/.test(c.pixelId) ? c.pixelId : "";
      gaId = /^G-[A-Z0-9]{4,16}$/.test(c.gaId || "") ? c.gaId! : "";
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

/** Google's standard gtag.js loader. Page views are sent by track("PageView"), per hash route. */
function loadGa() {
  if (window.gtag || !gaId) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () {
    // gtag.js reads the arguments object itself, not an array.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(gaId);
  document.head.appendChild(script);
  window.gtag("js", new Date());
  window.gtag("config", gaId, { send_page_view: false });
}

const granted = () => consent === "granted";
const measuring = () => !!pixelId && granted();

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
    () => (pixelId || gaId ? consent ?? "ask" : "off"),
  );
}

/** Which tools the store runs, for the cookie banner's wording. */
export const measurementTools = () => ({ meta: !!pixelId, ga: !!gaId });

/** True when an order should carry the shopper's consent, so the server reports the purchase. */
export const adsConsentGiven = () => measuring();

type Custom = { value?: number; currency?: "INR"; content_ids?: string[]; content_type?: "product"; num_items?: number };
/** When each event was last sent, to drop an identical repeat (e.g. a double render). */
const recent = new Map<string, number>();
/**
 * Reports an event to the Pixel and (except Purchase, which the server sends itself)
 * to our Conversions API endpoint, both with the same event id.
 */
export function track(name: string, custom: Custom = {}, eventId = createRequestId(), paymentType?: string) {
  const key = name + "|" + (custom.content_ids || []).join(",") + "|" + location.hash;
  void initMeta().then(() => {
    if (!granted() || !(pixelId || gaId)) return;
    // The same event for the same items twice within 2 s is one action.
    const now = Date.now();
    if (name !== "Purchase" && now - (recent.get(key) || 0) < 2000) return;
    recent.set(key, now);
    sendGa(name, custom, eventId, paymentType);
    if (!measuring()) return;
    loadPixel();
    const data = custom.value !== undefined ? { currency: "INR", ...custom } : custom;
    window.fbq?.("track", name, data, { eventID: eventId });
    if (name !== "Purchase")
      api("/track", send("POST", { event: name, eventId, url: location.href, consent: true, custom: data })).catch(
        () => {},
      );
  });
}

/** Meta's standard events under their Google Analytics 4 names. */
const gaNames: Record<string, string> = {
  PageView: "page_view",
  ViewContent: "view_item",
  AddToCart: "add_to_cart",
  InitiateCheckout: "begin_checkout",
  AddPaymentInfo: "add_payment_info",
  Purchase: "purchase",
};
/** The store uses hash routes (#/product/12): GA sees them as ordinary paths (/product/12). */
export const gaPagePath = (hash: string) => "/" + hash.replace(/^#\/?/, "").split("?")[0];

function sendGa(name: string, custom: Custom, eventId: string, paymentType?: string) {
  const event = gaNames[name];
  if (!gaId || !event) return;
  loadGa();
  if (event === "page_view") {
    const path = gaPagePath(location.hash);
    window.gtag?.("event", "page_view", {
      page_location: location.origin + path,
      page_path: path,
      page_title: document.title,
    });
    return;
  }
  const ids = custom.content_ids || [];
  const params: Record<string, unknown> = {
    currency: "INR",
    value: custom.value ?? 0,
    // With one product the item count is its quantity; GA needs per-item quantities.
    items: ids.map((id) => ({ item_id: id, quantity: ids.length === 1 ? custom.num_items || 1 : 1 })),
  };
  if (event === "purchase") params.transaction_id = eventId.replace(/^order-/, "");
  if (paymentType) params.payment_type = paymentType;
  window.gtag?.("event", event, params);
}
