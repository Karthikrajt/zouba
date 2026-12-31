import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createCoupons, discountFor, validateCoupon } from "../tools/coupons.mjs";

const percent = { code: "SAVE10", type: "percent", value: 10, active: true };
const flat = { code: "FLAT100", type: "flat", value: 100, minOrder: 500, active: true };

test("discounts: percent, cap, rupees, rounding down, and never free", () => {
  assert.equal(discountFor(percent, 800), 80);
  assert.equal(discountFor({ ...percent, maxDiscount: 50 }, 800), 50);
  assert.equal(discountFor({ ...percent, value: 15 }, 229.99), 34.49);
  assert.equal(discountFor({ ...flat }, 800), 100);
  assert.equal(discountFor({ ...flat }, 60), 59, "₹1 stays payable");
  assert.equal(discountFor({ ...flat }, 0.5), 0);
});

test("Studio input is checked", () => {
  assert.deepEqual(validateCoupon({ ...percent, code: " save 10 " }).coupon, {
    code: "SAVE10", type: "percent", value: 10, minOrder: 0, maxDiscount: null, endsOn: null, maxUses: null, active: true,
  });
  for (const bad of [
    { code: "A" }, { code: "SAVE-10" }, { value: 0 }, { value: 91 }, { value: 1.5 }, { value: "10" }, { type: "free" },
    { maxDiscount: 0 }, { endsOn: "2026-02-31" }, { endsOn: "soon" }, { maxUses: 0 }, { maxUses: 1.5 }, { minOrder: -1 }, { active: "yes" },
  ])
    assert.ok(validateCoupon({ ...percent, ...bad }).error, JSON.stringify(bad));
  assert.ok(validateCoupon({ ...flat, minOrder: 100 }).error, "a flat coupon can't cover the whole order");
});

function setup(coupon) {
  let time = Date.parse("2026-12-31T10:00:00Z");
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE orders(id TEXT PRIMARY KEY,customer_id TEXT,request_id TEXT,data TEXT)");
  const coupons = createCoupons(db, { now: () => time });
  coupons.handle({
    p: "/admin/coupons", method: "POST", body: coupon, reply() {}, fail: (_, e) => assert.fail(e),
  });
  let n = 0;
  return {
    coupons,
    at: (iso) => (time = Date.parse(iso)),
    order(over) {
      const o = {
        id: "o" + ++n, couponCode: coupon.code, discount: 10, phone: "9000000001", email: "a@example.test",
        paymentMode: "cod", status: "PendingManualConfirmation", createdAt: new Date(time).toISOString(), ...over,
      };
      db.prepare("INSERT INTO orders VALUES(?,?,?,?)").run(o.id, "guest", o.id, JSON.stringify(o));
      return o;
    },
  };
}
const ann = { phone: "9000000001", email: "a@example.test" };
const bob = { phone: "9000000002", email: "b@example.test" };

test("the end date lasts until midnight in India", () => {
  const { coupons, at } = setup({ ...percent, endsOn: "2026-12-31" });
  at("2026-12-31T18:29:00Z");
  assert.equal(coupons.quote("save10", 500, ann).discount, 50);
  at("2026-12-31T18:30:00Z");
  assert.match(coupons.quote("save10", 500, ann).error, /expired/);
});

test("one use per customer, by phone or email; a cancelled order gives it back", () => {
  const { coupons, order } = setup(percent);
  order({ status: "Cancelled" });
  assert.ok(coupons.quote("SAVE10", 500, ann).discount);
  order({});
  assert.match(coupons.quote("SAVE10", 500, { ...bob, email: " A@Example.test" }).error, /already used/);
  assert.match(coupons.quote("SAVE10", 500, { ...bob, phone: ann.phone }).error, /already used/);
  assert.ok(coupons.quote("SAVE10", 500, bob).discount);
});

test("unpaid online orders: owner can retry, others see the place held for 30 minutes, paying is rechecked", () => {
  const { coupons, order, at } = setup({ ...percent, maxUses: 1 });
  const waiting = order({ paymentMode: "razorpay", status: "PendingPayment" });
  assert.ok(coupons.quote("SAVE10", 500, ann).discount, "closing the payment window doesn't use it up");
  assert.match(coupons.quote("SAVE10", 500, bob).error, /fully used/);
  assert.equal(coupons.paymentProblem(waiting), "");
  at("2026-12-31T10:31:00Z");
  assert.ok(coupons.quote("SAVE10", 500, bob).discount, "the hold ends");
  order({ ...bob, paymentMode: "razorpay", status: "Confirmed" });
  assert.match(coupons.paymentProblem(waiting), /fully used/, "the late order can't go past the limit");
  assert.equal(coupons.paymentProblem({ id: "x" }), "", "orders without a coupon are unaffected");
});
