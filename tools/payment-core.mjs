import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
export const paymentDefaults = {
  enabled: false,
  mode: "test",
  codEnabled: false,
  testKeyId: "",
  testKeySecret: "",
  testWebhookSecret: "",
  liveKeyId: "",
  liveKeySecret: "",
  liveWebhookSecret: "",
};
export function seal(value, key) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), data]
    .map((x) => x.toString("base64"))
    .join(".");
}
export function unseal(value, key) {
  const [iv, tag, data] = value.split(".").map((x) => Buffer.from(x, "base64"));
  const cipher = createDecipheriv("aes-256-gcm", key, iv);
  cipher.setAuthTag(tag);
  return JSON.parse(
    Buffer.concat([cipher.update(data), cipher.final()]).toString(),
  );
}
export function validSignature(text, secret, signature) {
  if (typeof signature !== "string" || !/^[a-f0-9]{64}$/i.test(signature))
    return false;
  const expected = createHmac("sha256", secret).update(text).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}
export function credentials(c, mode = c.mode) {
  return {
    keyId: c[mode + "KeyId"],
    keySecret: c[mode + "KeySecret"],
    webhookSecret: c[mode + "WebhookSecret"],
  };
}
export function paymentStatus(c, liveAllowed = false) {
  const ready =
    ["test", "live"].includes(c.mode) &&
    Object.values(credentials(c)).every(Boolean);
  return {
    enabled: c.enabled && ready && (c.mode !== "live" || liveAllowed),
    mode: c.mode,
    codEnabled: c.codEnabled,
    configured: ready,
    liveAllowed,
  };
}
export function sanitizedConfig(c, liveAllowed = false) {
  return {
    ...paymentStatus(c, liveAllowed),
    testKeyId: c.testKeyId,
    liveKeyId: c.liveKeyId,
    testKeySecretConfigured: !!c.testKeySecret,
    testWebhookSecretConfigured: !!c.testWebhookSecret,
    liveKeySecretConfigured: !!c.liveKeySecret,
    liveWebhookSecretConfigured: !!c.liveWebhookSecret,
  };
}
export function mergePaymentConfig(current, input, liveAllowed = false) {
  const c = { ...current };
  for (const k of ["enabled", "codEnabled"]) {
    if (typeof input[k] !== "boolean")
      throw Error("Payment switches must be boolean.");
    c[k] = input[k];
  }
  if (!["test", "live"].includes(input.mode))
    throw Error("Select test or live mode.");
  c.mode = input.mode;
  if (c.mode === "live" && !liveAllowed)
    throw Error(
      "Live payments require deployment approval; this server is test-only.",
    );
  for (const mode of ["test", "live"]) {
    for (const key of ["KeyId", "KeySecret", "WebhookSecret"]) {
      const name = mode + key;
      if (input[name]) {
        if (typeof input[name] !== "string" || input[name].length > 512)
          throw Error("Invalid credential field.");
        c[name] = input[name].trim();
      }
      if (input["clear" + name[0].toUpperCase() + name.slice(1)] === true)
        c[name] = "";
    }
    const id = c[mode + "KeyId"];
    if (id && !new RegExp("^rzp_" + mode + "_[a-zA-Z0-9]+$").test(id)) {
      const Mode = mode === "test" ? "Test" : "Live";
      throw Error(
        mode === "live" && /^rzp_test_/.test(id)
          ? "Live Key ID: that is a test key (rzp_test_…). Live fields only take rzp_live_… keys. Clear the Live fields and leave them empty until you switch to live payments."
          : mode === "test" && /^rzp_live_/.test(id)
            ? "Test Key ID: that is a live key (rzp_live_…). Test fields only take rzp_test_… keys."
            : `${Mode} Key ID should look like rzp_${mode}_ followed by letters and digits.`,
      );
    }
  }
  // A live secret copied from the test side would fail at Razorpay; say so now.
  for (const [key, name] of [["KeySecret", "key secret"], ["WebhookSecret", "webhook signing secret"]])
    if (c["live" + key] && c["live" + key] === c["test" + key])
      throw Error(`Live ${name}: it is the same as the test one. Live payments need their own secret from Razorpay's live mode; leave it empty until then.`);
  if (c.enabled && !paymentStatus(c, liveAllowed).configured)
    throw Error(
      "Save a key ID, key secret and webhook secret for the selected mode before enabling Razorpay.",
    );
  return c;
}
export async function razorpayRequest(
  creds,
  route,
  { method = "GET", body } = {},
  fetcher = fetch,
) {
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetcher("https://api.razorpay.com/v1" + route, {
      method,
      headers: {
        Authorization:
          "Basic " +
          Buffer.from(creds.keyId + ":" + creds.keySecret).toString("base64"),
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });
    if (!response.ok)
      throw Error(
        "Razorpay could not complete the request. Check credentials and provider dashboard.",
      );
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}
export async function fetchCaptured(attempt, paymentId, fetcher = fetch) {
  if (!/^pay_[a-zA-Z0-9]+$/.test(paymentId))
    throw Error("Invalid payment reference.");
  const payment = await razorpayRequest(
    attempt.credentials,
    "/payments/" + paymentId,
    {},
    fetcher,
  );
  if (
    payment.order_id !== attempt.providerOrderId ||
    payment.amount !== attempt.amount ||
    payment.currency !== "INR"
  )
    throw Error("Payment does not match this order or amount.");
  if (payment.status !== "captured")
    throw Error(
      "Payment has not been captured. Check again after Razorpay confirms capture.",
    );
  return payment;
}
