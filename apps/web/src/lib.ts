/** Shared types and API helpers for the storefront and the admin studio. */
export type Product = {
  id: number;
  sku: string;
  name: string;
  category: string;
  price: number;
  salePrice: number | null;
  stock: number;
  image: string;
  gallery?: string;
  description: string;
  material: string;
  dimensions: string;
  care: string;
  active: boolean;
  isDemo: boolean;
  popularity: number;
};
export type Line = { product: Product; quantity: number };
export type User = { name: string; email: string; role: string };
export type OrderItem = {
  productId?: number;
  sku?: string;
  name: string;
  quantity: number;
  unitPrice: number;
};
export type Order = {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pin: string;
  subtotal?: number;
  /** Set when a coupon was used: its code and the money taken off the subtotal. */
  couponCode?: string;
  discount?: number;
  shipping?: number;
  total: number;
  status: string;
  paymentStatus: string;
  paymentMode?: string;
  gatewayMode?: string | null;
  createdAt: string;
  items: OrderItem[];
  customerId?: string | null;
  /** Placed without an account (guest checkout). */
  guest?: boolean;
  /** Set when an admin records cash collected for a COD or manual order. */
  cashReceivedAt?: string;
  cashReceivedBy?: string;
  /** The Delhivery parcel. Customers only get its number. */
  shipment?: Shipment;
  /** A Delhivery booking that got no clear answer yet. */
  booking?: { bookedAt: string };
  /** Set when a returned order's items were put back in stock. */
  restockedAt?: string;
};
export type Shipment = {
  waybill: string;
  mode: "test" | "live";
  stage: string;
  status: string;
  location?: string;
  note?: string;
  checkedAt?: string;
  pickup?: { id: string; date: string; time: string };
};
/** Delhivery's public tracking page for a parcel. */
export const trackingUrl = (waybill: string) =>
  "https://www.delhivery.com/track-v2/package/" + encodeURIComponent(waybill);
export type Category = {
  name: string;
  prefix: string;
  image: string;
  position: number;
  products: number;
};
export type Customer = {
  /** An account id, or "guest:<email>" for buyers who checked out without an account. */
  id: string;
  guest?: boolean;
  name: string;
  email: string;
  phone: string;
  address: string;
  orders: number;
  paidTotal: number;
  lastOrderAt: string | null;
};
/* Media paths the server accepts: bundled /assets files or server-named /uploads. */
export const imagePathRe =
  /^\/(?:assets\/[\w.-]+|uploads\/[a-f0-9]{32})\.(?:webp|png|jpe?g|gif)$/;
export const mediaPathRe =
  /^\/(?:assets\/[\w.-]+|uploads\/[a-f0-9]{32})\.(?:webp|png|jpe?g|gif|mp4|webm)$/;
export const isVideo = (src: string) => /\.(?:mp4|webm)$/i.test(src);
/** Whether a drawn image has transparent areas, checked on a 64px copy. */
function seeThrough(canvas: HTMLCanvasElement) {
  const small = document.createElement("canvas");
  small.width = small.height = 64;
  const g = small.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(canvas, 0, 0, 64, 64);
  return g.getImageData(0, 0, 64, 64).data.some((v, i) => i % 4 === 3 && v < 250);
}
/**
 * Re-encodes a JPG/PNG/WebP photo as WebP (JPEG in Safari) no larger than `maxWidth` × `maxHeight`, so phone
 * photos of several MB upload and load as a few hundred KB. GIFs, videos and anything that
 * would not get smaller are returned unchanged.
 */
export async function shrinkImage(
  file: File,
  maxWidth: number,
  maxHeight = maxWidth,
  quality = 0.82,
  type: "image/webp" | "image/jpeg" = "image/webp",
): Promise<File> {
  if (!/^image\/(?:jpeg|png|webp)$/.test(file.type) || typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const g = canvas.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const encode = (t: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, t, quality));
    // JPEG has no transparency (it would turn black), so see-through images keep their format.
    if (type === "image/jpeg" && seeThrough(canvas)) return file;
    let blob = await encode(type);
    // Safari can't write WebP and hands back a large PNG instead: use JPEG there.
    if (type === "image/webp" && blob?.type !== type && !seeThrough(canvas)) {
      type = "image/jpeg";
      blob = await encode(type);
    }
    // Keep the original when converting would not make the same kind of file smaller.
    if (!blob || blob.type !== type || (file.type === type && scale === 1 && blob.size >= file.size)) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + (type === "image/jpeg" ? ".jpg" : ".webp"), { type });
  } catch {
    return file;
  }
}
/**
 * Uploads one image or video as the raw request body, reporting progress from 0 to 1.
 * `of` names an earlier upload that this file is a copy of: its small "-sm" version, or with
 * variant "feed" its JPEG copy for the Meta catalogue.
 */
export function uploadFile(
  file: File,
  onProgress?: (fraction: number) => void,
  of = "",
  variant: "sm" | "feed" = "sm",
): Promise<{ path: string; kind: "image" | "video" }> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", "/api/admin/uploads" + (of ? `?of=${of}&variant=${variant}` : ""));
    x.withCredentials = true;
    x.setRequestHeader("X-Zouba-Request", "1");
    x.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => {
      let body: { path?: string; kind?: "image" | "video"; error?: string } = {};
      try {
        body = JSON.parse(x.responseText);
      } catch {}
      if (x.status === 200 && body.path) resolve(body as { path: string; kind: "image" | "video" });
      else reject(new Error(body.error || `Upload failed (${x.status}).`));
    };
    x.onerror = () => reject(new Error("Upload failed. Check your connection and try again."));
    x.send(file);
  });
}
export type Settings = {
  id: number;
  whatsApp: string;
  shippingFee: number;
  freeShippingThreshold: number;
  acceptManualOrders: boolean;
  supportEmail: string;
  contentJson?: string;
};
export const money = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(n);
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  // Statically false in normal builds, so the preview stand-in is not bundled.
  if (import.meta.env.VITE_PREVIEW === "1")
    return (await import("./preview-api")).previewApi(
      path,
      options,
    ) as Promise<T>;
  const r = await fetch("/api" + path, {
    credentials: "same-origin",
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Zouba-Request": "1",
      ...options.headers,
    },
  });
  if (!r.ok) {
    const b = await r.json().catch(() => ({}));
    throw new Error(
      b.error ||
        b.detail ||
        (r.status === 401
          ? "Please sign in to continue."
          : r.status === 403
            ? "Access denied."
            : `Request failed (${r.status}). Please try again.`),
    );
  }
  return r.status === 204 ? (undefined as T) : r.json();
}
export const send = (method: string, data: unknown) => ({
  method,
  body: JSON.stringify(data),
});
