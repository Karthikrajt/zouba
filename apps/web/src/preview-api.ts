/**
 * In-browser stand-in for the REST API, used only by the static design-preview build
 * (VITE_PREVIEW=1). It serves the demo catalogue read-only and refuses everything that
 * needs a real backend: accounts, orders, payments and admin.
 */
import demoProducts from "../../../data/demo-products.json";

type DemoProduct = (typeof demoProducts)[number] & { salePrice: number | null };

export const PREVIEW_MESSAGE =
  "This is a design preview. Sign-in, checkout and admin need the live store and are turned off here.";

const products = (demoProducts as DemoProduct[]).filter((p) => p.active);
const priceOf = (p: DemoProduct) => p.salePrice ?? p.price;

export async function previewApi(path: string, options: RequestInit = {}): Promise<unknown> {
  const method = (options.method || "GET").toUpperCase();
  const url = new URL(path, "http://preview");
  const q = url.searchParams;
  if (method === "GET") {
    if (url.pathname === "/settings")
      return { id: 1, whatsApp: "", supportEmail: "", shippingFee: 0, freeShippingThreshold: 999, acceptManualOrders: false, contentJson: "{}" };
    if (url.pathname === "/categories") return [...new Set(products.map((p) => p.category))].sort();
    if (url.pathname === "/payments/options") return { enabled: false, mode: "test", codEnabled: false, configured: false };
    if (url.pathname === "/products") {
      // Mirrors the server's filtering, sorting and paging rules.
      let list = products;
      const search = q.get("search")?.toLowerCase();
      if (search) list = list.filter((p) => (p.name + " " + p.sku).toLowerCase().includes(search));
      if (q.get("category")) list = list.filter((p) => p.category === q.get("category"));
      if (q.get("min")) list = list.filter((p) => priceOf(p) >= Number(q.get("min")));
      if (q.get("max")) list = list.filter((p) => priceOf(p) <= Number(q.get("max")));
      if (q.get("offers") === "1") list = list.filter((p) => p.salePrice != null);
      const sort = q.get("sort");
      const discount = (p: DemoProduct) => (p.salePrice == null ? 0 : 1 - p.salePrice / p.price);
      list = [...list].sort((a, b) =>
        sort === "price-asc" ? priceOf(a) - priceOf(b)
          : sort === "price-desc" ? priceOf(b) - priceOf(a)
            : sort === "newest" ? b.id - a.id
              : sort === "discount" ? discount(b) - discount(a) || b.popularity - a.popularity
                : b.popularity - a.popularity,
      );
      const page = Math.max(1, Number(q.get("page")) || 1);
      const pageSize = Math.min(48, Math.max(1, Number(q.get("pageSize")) || 12));
      return { items: list.slice((page - 1) * pageSize, page * pageSize), total: list.length, page, pageSize };
    }
    const match = url.pathname.match(/^\/products\/(\d+)$/);
    if (match) {
      const p = products.find((x) => x.id === Number(match[1]));
      if (p) return p;
      throw new Error("Product not found.");
    }
    if (url.pathname === "/auth/me" || url.pathname === "/orders") throw new Error("Please sign in to continue.");
  }
  throw new Error(PREVIEW_MESSAGE);
}
