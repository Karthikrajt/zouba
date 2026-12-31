# REST contract

Base path `/api`. JSON camelCase. For mutations send `Content-Type: application/json` and `X-Zouba-Request: 1`. Authentication uses a same-origin cookie; browser fetch includes credentials. Error responses use `error` or ASP.NET Problem Details `detail`. Common statuses: 400 invalid input, 401 sign-in required, 403 forbidden, 404 absent, 409 conflict, 429 rate limit, 503 payment unavailable.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | /health | Public | Process health (not database readiness) |
| GET | /settings | Public | Configured public contact/shipping settings |
| GET | /categories | Public | Categories with at least one active product, in admin order; `?detail=1` adds each cover image |
| GET | /products | Public | search, category, min, max, `offers=1` (only pieces with a sale price), sort (`newest`, `price-asc`, `price-desc`, `discount`; default featured), page, pageSize |
| GET | /products/{id} | Public | Active product detail |
| POST | /auth/register | Public | email, name, password (12–128 characters) |
| POST | /auth/login | Public | email, password; issues cookie |
| POST | /auth/logout | Public | Invalidates current session |
| GET | /auth/me | Customer | Name, email and role |
| POST | /auth/recovery | Public | Honest manual-support message; sends no email |
| GET | /orders | Customer | Current user's order history |
| POST | /orders | Customer | Validated unpaid manual order request |
| POST | /coupons/check | Public | `code`, `items`, optional `phone` and `email`: returns `{ code, discount }`, or 409 with the reason. 10/min per IP |
| GET/POST | /admin/coupons | Admin | List coupons with `uses` and `discountGiven` / create one: `code`, `type` (`percent` or `flat`), `value`, `minOrder`, `maxDiscount` (percent only), `endsOn` (YYYY-MM-DD, end of day in India), `maxUses`, `active` |
| PUT | /admin/coupons/{code} | Admin | Change everything except the code |
| GET | /admin/overview | Admin | Order/customer/product counts, paid revenue, low stock |
| GET | /admin/uploads/heavy | Admin | Uploaded photos over 600 KB that have no light JPEG copy yet |
| GET/POST | /admin/products | Admin | List/create products |
| PUT | /admin/products/{id} | Admin | Update product, stock or archive |
| GET | /admin/orders | Admin | Latest 200 orders including delivery details |
| PUT | /admin/orders/{id}/status | Admin | Validated lifecycle transition; `cashReceived: true` on Shipped→Delivered records cash for an unpaid COD/manual order |
| PUT | /admin/orders/{id}/cash-received | Admin | Records cash later for a delivered, unpaid COD/manual order (marks it Paid) |
| GET | /admin/customers | Admin | Customer accounts with order count, paid total, latest phone and address; never password data |
| GET/POST | /admin/users | Admin | List every account (role, active, created, last sign-in; never password data) / add one: `name`, `email`, `role` (`Admin` or `Customer`), `password` (14+ characters for Admin, 12+ for Customer) |
| PUT | /admin/users/{id} | Admin | Change `name`, `role` or `disabled`. Not your own role or status, not the hosting-settings administrator, and never the last active administrator. A role or status change signs the account out |
| GET | /admin/analytics/report/{name} | Admin | A GA4 report (`overview`, `realtime`, `user-acquisition`, `traffic-acquisition`, `pages`, `landing`, `events`, `key-events`, `monetization`, `geo`, `tech`) for `start`, `end` (YYYY-MM-DD) and `compare` (`previous`, `year`, `none`); `refresh=1` skips the cache. `source` is `ga4` or `demo` |
| GET/PUT | /admin/analytics/settings | Admin | GA4 `propertyId` and encrypted write-only `serviceAccountJson` (`clearKey` removes it); returns status and last sync, never the key |
| GET | /auth/options | Public | `{ googleClientId }`: empty when Google sign-in is off |
| POST | /auth/google | Public | `{ credential }`: a Google ID token from Google Identity Services. Checked against Google's signing keys, this store's client ID, expiry and a Google-verified email. Signs in the account with that Google ID or email, or creates a customer. 404 when off, 401 for a bad token, 403 for a turned-off account. Rate-limited like other sign-ins |
| GET/PUT | /admin/sign-in | Admin | `{ googleClientId }` (a `…apps.googleusercontent.com` web client ID; blank turns Google sign-in off) |
| PUT | /admin/users/{id}/password | Admin | Set a new `password` and sign the account out (your own other sessions only, when it's you) |
| GET/POST | /admin/categories | Admin | List categories (with product counts) / create one: name, optional SKU prefix and cover image |
| PUT | /admin/categories | Admin | Rename (`from`, `to`) and optionally change `prefix` or `image`; renames products too |
| DELETE | /admin/categories/{name} | Admin | Delete a category no product uses |
| GET | /marketing/config | Public | The store's Meta Pixel ID and Google Analytics measurement ID (both public by design) |
| POST | /track | Public | Browser ads events (PageView, ViewContent, AddToCart, InitiateCheckout) for the Meta Conversions API; requires `consent: true`; 60/min per IP |
| GET | /feeds/meta-catalog.csv | Public | Active products as a Meta catalogue data feed (JPEG photos, INR prices); demo products only when enabled |
| GET | /feeds/meta-catalog.xml | Public | The same catalogue as an RSS 2.0 XML feed with `g:` product fields |
| GET/PUT | /admin/marketing | Admin | Pixel ID, encrypted write-only Conversions API token, test event code, demo-in-feed switch, Google Analytics `gaId` (G-…; omitted keeps the saved one) |
| POST | /admin/marketing/test | Admin | Sends one PageView to Meta to check the token |
| POST | /admin/uploads | Admin | Raw file body (not JSON). JPG/PNG/WebP/GIF up to 10 MB or MP4/WebM up to 50 MB, type checked from the file's bytes; returns `{ path, kind }`. `?of=<name>` stores that upload's 600px "-sm" copy; with `&variant=feed` its JPEG catalogue copy ("-feed") |
| GET | /uploads/{name} | Public | Uploaded media, with byte ranges for video |
| GET | /shipping/pincode/{pin} | Public | `{ checked, serviceable }`: whether Delhivery delivers there. `checked: false` (and `serviceable: true`) when Delhivery is off or can't be reached; 20/min per IP |
| GET/PUT | /admin/shipping | Admin | Delhivery settings: `enabled`, `mode` (`test`/`live`), encrypted write-only `testToken`/`liveToken` (`clearTestToken`/`clearLiveToken` remove them), `pickupLocation`, `gstin`, `hsn`, usual parcel |
| POST | /admin/shipping/test-connection | Admin | Read-only check of the saved token |
| POST | /admin/shipping/pickup | Admin | `date`, `time` (India): one pickup for every parcel waiting |
| POST | /admin/orders/{id}/shipment | Admin | Books a prepaid parcel: `weight` (g), `length`, `width`, `height` (cm); `confirmUnpaid: true` when no real payment is recorded. Refuses unpaid COD orders |
| POST | /admin/orders/{id}/shipment/refresh, /cancel | Admin | Fetch the latest tracking (also settles a booking that got no clear answer) / cancel before pickup |
| GET | /admin/orders/{id}/shipment/label | Admin | Redirects to Delhivery's 4×6 label PDF |
| PUT | /admin/orders/{id}/restock | Admin | Puts a Returned order's items back in stock, once |
| PUT | /admin/settings | Admin | Contact, shipping, manual ordering flag |
| GET | /payments/options | Public | Available payment modes; no credentials |
| GET/PUT | /admin/payments | Admin | Masked configuration / encrypted write-only secrets |
| POST | /admin/payments/test-connection | Admin | Read-only provider credential check |
| GET | /admin/payments/audit | Admin | Configuration audit without secrets |
| POST | /payments/create | Customer | orderId; creates/reuses server-priced gateway order |
| POST | /payments/verify | Customer | orderId plus Razorpay callback fields; signature and captured-state checks |
| POST | /payments/webhook | Signed provider | Raw-body HMAC, event deduplication and provider capture verification |

Sort values: featured (demo popularity), price-asc, price-desc, newest. pageSize 1–48, default 12.

Checkout example:

```json
{"name":"Test Customer","email":"customer@example.test","phone":"9876543210","address":"123 Test Street","city":"Chennai","state":"Tamil Nadu","pin":"600001","items":[{"productId":1,"quantity":1}],"requestId":"a4b39794-5239-42cb-bf50-d643b4e07ce4"}
```

The server ignores browser totals/payment flags, computes prices from the database and stores Unpaid. Indian mobile/PIN syntax is validated; postal serviceability is not verified. Reuse the requestId when retrying the same checkout request. Status path: PendingManualConfirmation → Confirmed → Processing → Shipped → Delivered; cancellation is allowed before shipment and restores stock. Cancelled/delivered states are terminal.

Razorpay is disabled by default until the selected environment has Key ID, Key Secret and webhook secret saved through admin. Payment settings never return secret values. In PUT /admin/payments, blank values keep existing secrets; clearTestKeySecret/clearTestWebhookSecret (and Live equivalents) explicitly remove them. Set enabled, codEnabled and mode in every payment configuration write.

Checkout accepts paymentMode = manual, cod or razorpay. The API rejects disabled modes; manual/COD remain Unpaid. Razorpay starts PendingPayment and becomes Confirmed/Paid only after server verification of captured payment. Do not trust a browser paymentStatus field. Gateway creation returns only the public key ID, order ID, amount, currency and mode.

Webhook requests omit X-Zouba-Request/Origin checks because they are authenticated using X-Razorpay-Signature over exact raw bytes and X-Razorpay-Event-Id for replay detection. Subscribe to payment.captured. Both callback and webhook verify amount/order/currency and captured status using Razorpay's server API.

Store settings accept contentJson for branding/homepage/contact/policy content; secrets are never part of that field. See ADMIN-AND-PAYMENTS.md for configuration, constraints and reconciliation limits.

**Guest checkout:** `POST /orders` works without signing in. Guests send a random `guestKey` (UUID); the server keeps only its SHA-256 hash. Retrying with the same `requestId` and key returns the same order, and `/payments/create` and `/payments/verify` accept the key instead of a session. Order history (`GET /orders`) still needs an account. Orders may include `consent: true` and `pageUrl` so the server can report the purchase to Meta.

**Coupons:** `POST /orders` accepts `couponCode` with `couponDiscount`, the discount the shopper was shown. The server works the discount out again and refuses the order (409) if the code is no longer valid or the amount differs. The discount comes off the product subtotal only: `total = subtotal - discount + shipping`, and free shipping is judged on the subtotal before the coupon. Orders store `couponCode` and `discount`. Each customer (account, phone or email) can use a code once. Cancelled orders give the use back; unpaid online orders do not count for that customer, and hold a place in the total limit for 30 minutes. `/payments/create` checks the limits again.
