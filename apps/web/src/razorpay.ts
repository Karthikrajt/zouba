export type PaymentOptions = {
  enabled: boolean;
  mode: "test" | "live";
  codEnabled: boolean;
  configured: boolean;
};
type CheckoutResult = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};
type RazorpayConstructor = new (options: Record<string, unknown>) => {
  open: () => void;
  on: (event: string, handler: (response: unknown) => void) => void;
};
declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}
let script: Promise<void> | undefined;
export async function openRazorpay(
  data: {
    keyId: string;
    providerOrderId: string;
    amount: number;
    currency: string;
    mode: string;
  },
  customer: { name: string; email: string; phone: string },
): Promise<CheckoutResult> {
  if (!window.Razorpay) {
    script ??= new Promise((resolve, reject) => {
      const el = document.createElement("script");
      el.src = "https://checkout.razorpay.com/v1/checkout.js";
      el.onload = () => resolve();
      el.onerror = () => {
        script = undefined;
        el.remove();
        reject(
          Error(
            "Razorpay checkout could not load. Your order remains unpaid; retry from your order history.",
          ),
        );
      };
      document.head.appendChild(el);
    });
    await script;
  }
  return new Promise((resolve, reject) => {
    if (!window.Razorpay) return reject(Error("Razorpay is unavailable."));
    const checkout = new window.Razorpay({
      key: data.keyId,
      order_id: data.providerOrderId,
      amount: data.amount,
      currency: data.currency,
      name: "ZOUBA Jewellery & Accessories",
      description:
        data.mode === "test" ? "Test payment — no real money" : "ZOUBA order",
      prefill: {
        name: customer.name,
        email: customer.email,
        contact: customer.phone,
      },
      theme: { color: "#710014" },
      handler: (result: CheckoutResult) => resolve(result),
      modal: {
        ondismiss: () =>
          reject(
            Error(
              "Checkout closed. Your unpaid order remains in order history; you can retry payment.",
            ),
          ),
      },
    });
    checkout.on("payment.failed", () =>
      reject(
        Error("Payment was not confirmed. Check your order before retrying."),
      ),
    );
    checkout.open();
  });
}
