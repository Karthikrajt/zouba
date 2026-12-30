/**
 * Coupon codes: a customer types one at checkout and money comes off the products (never the
 * delivery fee), on top of any sale price. The server alone works out the discount.
 */
const HOLD_MS = 30 * 60000;
const CODE = /^[A-Z0-9]{3,20}$/;
export const cleanCode = (v) => (typeof v === "string" ? v.replace(/\s+/g, "").toUpperCase() : "");
const lower = (v) => (typeof v === "string" ? v.trim().toLowerCase() : "");
const isMoney = (v, max) => Number.isFinite(v) && v >= 0 && v <= max;
const rupees = (n) => "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
/** The last moment of an end date (YYYY-MM-DD) in India, where the store trades. */
const endOf = (date) => Date.parse(date + "T23:59:59.999+05:30");
const realDate = (d) =>
  typeof d === "string" && /^20\d\d-\d\d-\d\d$/.test(d) &&
  !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);

/** Money off a product subtotal, in rupees. At least ₹1 always stays payable (Razorpay's minimum). */
export function discountFor(coupon, subtotal) {
  const paise = Math.round(subtotal * 100);
  let off = coupon.type === "percent"
    ? Math.floor((paise * coupon.value) / 100)
    : Math.round(coupon.value * 100);
  if (coupon.type === "percent" && coupon.maxDiscount != null)
    off = Math.min(off, Math.round(coupon.maxDiscount * 100));
  return Math.max(0, Math.min(off, paise - 100)) / 100;
}

/** Checks Studio input. Returns { error } or { coupon }. */
export function validateCoupon(x) {
  const code = cleanCode(x.code);
  if (!CODE.test(code)) return { error: "Use 3 to 20 letters and numbers for the code." };
  if (!["percent", "flat"].includes(x.type)) return { error: "Choose a percentage or a rupee amount." };
  if (x.type === "percent" && !(Number.isInteger(x.value) && x.value >= 1 && x.value <= 90))
    return { error: "Enter a whole percentage from 1 to 90." };
  if (x.type === "flat" && !(isMoney(x.value, 100000) && x.value >= 1))
    return { error: "Enter an amount from ₹1 to ₹1,00,000." };
  const minOrder = x.minOrder ?? 0;
  if (!isMoney(minOrder, 1000000)) return { error: "Enter a minimum order of ₹0 or more." };
  // Otherwise a ₹500 code would make a ₹400 order almost free.
  if (x.type === "flat" && minOrder <= x.value)
    return { error: `Set a minimum order above ${rupees(x.value)}, so an order is never free.` };
  const maxDiscount = x.type === "percent" ? (x.maxDiscount ?? null) : null;
  if (maxDiscount !== null && !(isMoney(maxDiscount, 100000) && maxDiscount >= 1))
    return { error: "Enter a maximum discount of ₹1 or more, or leave it blank." };
  const endsOn = x.endsOn || null;
  if (endsOn && !realDate(endsOn)) return { error: "Choose a valid end date." };
  const maxUses = x.maxUses ?? null;
  if (maxUses !== null && !(Number.isInteger(maxUses) && maxUses >= 1 && maxUses <= 1000000))
    return { error: "Enter a whole number of uses, or leave it blank for no limit." };
  if (typeof x.active !== "boolean") return { error: "Choose whether the coupon is on or off." };
  return { coupon: { code, type: x.type, value: x.value, minOrder, maxDiscount, endsOn, maxUses, active: x.active } };
}

export function createCoupons(db, { now = Date.now } = {}) {
  db.exec("CREATE TABLE IF NOT EXISTS coupons(code TEXT PRIMARY KEY,data TEXT NOT NULL)");
  const find = (code) => {
    const row = db.prepare("SELECT data FROM coupons WHERE code=?").get(code);
    return row ? JSON.parse(row.data) : null;
  };
  /** Orders holding a coupon. A cancelled order gives its use back. */
  const couponOrders = () =>
    db
      .prepare("SELECT data FROM orders WHERE json_extract(data,'$.couponCode') IS NOT NULL")
      .all()
      .map((r) => JSON.parse(r.data))
      .filter((o) => o.status !== "Cancelled");
  const awaitingPayment = (o) => o.paymentMode === "razorpay" && o.status === "PendingPayment";
  const sameCustomer = (o, who) =>
    (!!who.customerId && o.customerId === who.customerId) ||
    (!!who.phone && o.phone === who.phone) ||
    (!!lower(who.email) && lower(o.email) === lower(who.email));
  /**
   * Why `who` can't use this coupon now, or "". An unpaid online order does not use up its owner's
   * coupon (they may have closed the payment window to start again), but for half an hour it holds
   * a place in the total so that other shoppers can't go past the limit.
   */
  const usageProblem = (coupon, who, exceptOrderId) => {
    const orders = couponOrders().filter((o) => o.couponCode === coupon.code && o.id !== exceptOrderId);
    if (orders.some((o) => !awaitingPayment(o) && sameCustomer(o, who)))
      return "You have already used this coupon.";
    const taken = orders.filter(
      (o) => !awaitingPayment(o) || (!sameCustomer(o, who) && now() - Date.parse(o.createdAt) < HOLD_MS),
    ).length;
    return coupon.maxUses !== null && taken >= coupon.maxUses ? "This coupon has been fully used." : "";
  };
  /** { code, discount } for a code typed at checkout, or { error }. */
  const quote = (typed, subtotal, who) => {
    const coupon = find(cleanCode(typed));
    if (!coupon || !coupon.active) return { error: "This coupon code isn't valid." };
    if (coupon.endsOn && now() > endOf(coupon.endsOn)) return { error: "This coupon has expired." };
    if (subtotal < coupon.minOrder)
      return { error: `This coupon needs an order of ${rupees(coupon.minOrder)} or more.` };
    const problem = usageProblem(coupon, who);
    return problem ? { error: problem } : { code: coupon.code, discount: discountFor(coupon, subtotal) };
  };
  return {
    quote,
    /** Rechecked just before an online payment opens: the code may have been used up since ordering. */
    paymentProblem(order) {
      const coupon = order.couponCode && find(order.couponCode);
      return coupon ? usageProblem(coupon, order, order.id) : "";
    },
    /** Studio routes; the caller has already checked for an administrator. */
    handle({ p, method, body, reply, fail }) {
      if (p === "/admin/coupons" && method === "GET") {
        const used = couponOrders().filter((o) => !awaitingPayment(o));
        const list = db.prepare("SELECT data FROM coupons ORDER BY rowid DESC").all().map((r) => JSON.parse(r.data));
        reply(200, list.map((c) => {
          const mine = used.filter((o) => o.couponCode === c.code);
          return {
            ...c,
            uses: mine.length,
            discountGiven: Math.round(mine.reduce((n, o) => n + o.discount, 0) * 100) / 100,
            expired: !!c.endsOn && now() > endOf(c.endsOn),
          };
        }));
        return true;
      }
      const create = p === "/admin/coupons" && method === "POST";
      const update = p.startsWith("/admin/coupons/") && method === "PUT";
      if (!create && !update) return false;
      // The code itself never changes: past orders refer to it.
      const checked = validateCoupon(update ? { ...body, code: p.slice(15) } : body);
      if (checked.error) return (fail(400, checked.error), true);
      const { coupon } = checked;
      const current = find(coupon.code);
      if (create && current) return (fail(409, "You already have a coupon with this code."), true);
      if (update && !current) return (fail(404, "Coupon not found."), true);
      db.prepare("INSERT INTO coupons VALUES(?,?) ON CONFLICT(code) DO UPDATE SET data=excluded.data")
        .run(coupon.code, JSON.stringify(coupon));
      reply(200, coupon);
      return true;
    },
  };
}
