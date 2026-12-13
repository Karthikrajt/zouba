import { createContext, useContext, useSyncExternalStore } from "react";
import type { Product, Settings } from "../lib";
import type { StoreContent } from "../AdminConfiguration";

/** Storefront-wide actions, so deep components don't need prop drilling. */
export type Store = {
  add: (p: Product, q?: number) => void;
  buy: (p: Product, q: number) => void;
  whatsapp: (p: Product, q: number) => void;
  quickView: (p: Product) => void;
  openSearch: () => void;
  settings: Settings;
  content: StoreContent;
};
export const StoreCtx = createContext<Store | null>(null);
export function useStore() {
  const s = useContext(StoreCtx);
  if (!s) throw new Error("useStore outside StoreCtx");
  return s;
}

/* ---- Wishlist: a tiny external store persisted per browser ---- */
const KEY = "zouba-wishlist";
let items: Product[] = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((p) => p && typeof p.id === "number") : [];
  } catch {
    return [];
  }
})();
const listeners = new Set<() => void>();
function save(next: Product[]) {
  items = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {}
  listeners.forEach((l) => l());
}
export const wishlist = {
  toggle(p: Product) {
    save(items.some((x) => x.id === p.id) ? items.filter((x) => x.id !== p.id) : [p, ...items]);
  },
  remove(id: number) {
    save(items.filter((x) => x.id !== id));
  },
};
export function useWishlist() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => items,
  );
}

/* ---- Recently viewed pieces, newest first (max 8) ---- */
const RECENT = "zouba-recent";
let recent: Product[] = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT) || "[]");
    return Array.isArray(v) ? v.filter((p) => p && typeof p.id === "number").slice(0, 8) : [];
  } catch {
    return [];
  }
})();
const recentListeners = new Set<() => void>();
export function rememberViewed(p: Product) {
  recent = [p, ...recent.filter((x) => x.id !== p.id)].slice(0, 8);
  try {
    localStorage.setItem(RECENT, JSON.stringify(recent));
  } catch {}
  recentListeners.forEach((l) => l());
}
export function useRecentlyViewed() {
  return useSyncExternalStore(
    (l) => {
      recentListeners.add(l);
      return () => recentListeners.delete(l);
    },
    () => recent,
  );
}
