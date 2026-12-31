# Admin configuration and Razorpay

## Access

Create the initial administrator using the documented environment-driven command in README.md, then sign in at `/#/account` and open `/#/admin`. No shared/default administrator password exists. Customer accounts cannot access admin configuration APIs. Do not paste API secrets into chat.

### Users (Studio → Users)

- Lists every account with its role (Administrator or Customer), status and last sign-in.
- **Add user** creates an administrator (password 14+ characters) or a customer (12+). Share the temporary password privately; they sign in at `/#/account`.
- **Edit** changes the name, the role, or turns the account off. A turned-off account can't sign in and is signed out at once; its orders stay. Turning it back on restores access.
- **Set password** sets a new password and signs that person out everywhere.
- Safeguards: you can't change your own role or turn off your own account, the store always keeps one active administrator, and the administrator from the hosting settings (`ZOUBA_BOOTSTRAP_ADMIN`) can only be changed there. Each change is recorded in the `user_audit` table.
- There are two roles. Every administrator has full access to Studio.

### Sign in with Google

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials) → APIs & Services → Credentials, set up the OAuth consent screen (External, app name ZOUBA, your support email), then create an **OAuth client ID** of type **Web application**.
2. Under **Authorised JavaScript origins** add `https://zouba.in` and `https://www.zouba.in`. No redirect URI is needed.
3. Paste the client ID into Studio → Users → Sign in with Google and save. "Continue with Google" then appears on `/#/account` and on the Studio sign-in page.

How accounts match: the first Google sign-in links to an existing account with the same email (keeping its role), otherwise it creates a customer. Later sign-ins use Google's permanent account ID, so a different Google account claiming the same email is refused. Turned-off accounts can't sign in with Google either. The server checks Google's token signature itself (keys from `www.googleapis.com`, cached); the client ID is public and not a secret.

## Configurable in the admin dashboard

- Products: name, SKU, category, prices, sale price, stock, primary image/gallery paths, specifications, care text, visibility and Demo flag.
- Categories: assign through products, rename across products.
- Orders: customer/delivery details and validated fulfilment transitions.
- Settings: store name, brand colours, logo/hero asset paths, announcement, homepage title/introduction/button/story, Offer zone banner text, Pick of the week, contact address/phone/email, WhatsApp, Instagram, shipping fee/free-shipping threshold and manual ordering.
- Settings → customer pages: About, Contact, Shipping, Returns, Privacy, Terms, FAQ and Care. Text is rendered as plain paragraphs, without arbitrary HTML.
- Payments: independent COD switch, Razorpay switch, environment selection, separate test/live Key IDs, Key Secrets and webhook signing secrets, credential connection check, configuration audit.

Image paths refer to files installed under `/assets`; browser file uploads and image resizing are not implemented. Structural features such as new pages, tax calculation rules, discounts, backend/database connections, encryption roots and host deployment settings still require implementation or deployment configuration. This dashboard is not a generic visual website builder.

## Set up test payments

1. Open the official `https://razorpay.com/` and its dashboard in your own browser. The requested `razorapay.com` spelling is not used by this application.
2. Obtain test API credentials from your Razorpay account. In ZOUBA Admin → Payments, enter the Test Key ID (`rzp_test_…`), Test Key Secret and your separately chosen webhook signing secret. Save. Never use a live key in a test field.
3. Configure automatic capture in Razorpay. Configure a `payment.captured` webhook to your deployed HTTPS `/api/payments/webhook` endpoint using the same signing secret. Local preview is not a public webhook receiver; a real staging HTTPS URL is required for the end-to-end webhook test.
4. Select Test and enable Razorpay. Choose separately whether to offer Cash on Delivery and/or manual unpaid requests. Save.
5. Use **Check saved credentials** to make a read-only request to Razorpay. It does not create an order or payment.
6. Place a test order and choose Razorpay. The server creates a gateway order from the database total in paise. The browser opens Standard Checkout; a callback is accepted only after signature verification and a server-side fetch showing the matching order, currency, amount and `captured` status.
7. Test failure, dismissal, retry, duplicate callbacks and webhooks. Unpaid Razorpay orders remain in order history with a retry button. A completed payment is confirmed by callback verification or the signed webhook.

Available UPI/card/netbanking and other gateway methods depend on Razorpay account activation and configuration. They are not implemented as direct UPI transfers, nor does toggling an option in ZOUBA activate a method at Razorpay.

## Ship with Delhivery (Studio → Shipping)

1. In Delhivery One, finish KYC, recharge the wallet, and add your address under Settings → Pickup Location. Ask Delhivery to confirm that they accept imitation jewellery.
2. In Settings → API Setup, request the live API token. It is shown once, so paste it straight into Studio → Shipping. Requesting a new one stops the old one.
3. Enter the pickup location name exactly as in Delhivery One, your GST number if you have one, and the usual parcel size. Save, then **Check saved token**.
4. Switch on **Use Delhivery**. Checkout now refuses PIN codes that Delhivery doesn't serve. If Delhivery can't be reached, orders still go through.
5. On a confirmed order, press **Ship with Delhivery**. In Live mode this books a real parcel and Delhivery charges the wallet. Print the label, then **Request pickup** once for all waiting parcels.

Orders move to Shipped, Delivered or Returned from Delhivery's tracking. Returned items go back into stock only when you press **Put back in stock**.

## Secrets

Secrets are write-only in admin: the API returns `…Configured` flags, not secret values. Blank secret fields preserve existing values; explicit Clear removes them. Separate test/live fields and a test-only deployment gate reduce accidental real transactions. Configuration changes and connection checks record actor/event/time without credentials.

- Local fallback: AES-256-GCM encrypts gateway configuration and attempt credential snapshots. The encryption key is `ZOUBA_CONFIG_KEY` (base64 of 32 random bytes), or a development-only `.local/payment-master.key` generated with owner-only permissions. The key is outside the database, never included in the downloadable ZIP, and must be backed up separately. Losing it makes stored credentials unreadable.
- ASP.NET: Data Protection encrypts configuration/attempt payloads. Set `DataProtection__KeyPath` to private persistent key storage. Protect that key directory through OS permissions and host encryption or a supported key-wrapping mechanism. Never serve it from wwwroot or include it in source control/backups accessible to visitors.
- Only public Key ID and provider order reference are sent to Razorpay Checkout. Key Secrets and webhook secrets stay on the server. All real credential entry and admin traffic require HTTPS in a deployed environment.

A server encryption root, database password and persistent key path are deployment secrets and intentionally cannot be replaced through the same admin screen they protect.

## Live payments

Live mode remains locked unless the deployment explicitly sets `Payments__AllowLive=true` (ASP.NET) or `ZOUBA_ALLOW_LIVE_PAYMENTS=true` (development fallback; do not use that fallback for public hosting). No such override has been enabled here. Obtain the owner's launch approval, complete Razorpay account activation and the real test flow, validate production .NET/PostgreSQL, and remove all Demo listings before approving a live deployment. The API refuses live payments for Demo products.

## Failure/reconciliation limits

A provider create request may succeed remotely even when its HTTP response is lost. The application saves a `creating` attempt before contacting Razorpay and refuses another gateway creation for that order until the ambiguity is reconciled. There is no automatic blind retry. Operations must look up the order receipt in Razorpay and reconcile the stored attempt under a reviewed maintenance procedure; a self-service reconciliation/refund admin interface is not included.

Credential rotation is blocked while pending attempts exist, because pending callbacks may still need the original credentials. Unpaid orders reserve stock until cancellation; no automatic expiry task is implemented. Cancelling a paid order is flagged `RefundRequired`; it does not call a refund API. A capture arriving after cancellation is flagged `PaidNeedsReview` and does not restore the order to fulfilment. Those states require manual reconciliation and are not counted as ordinary paid sales.

## Verification boundary

23 automated test groups pass against the SQLite fallback and synthetic/mocked Razorpay responses. These tests do not call Razorpay or collect money. No real test credentials were supplied, no Razorpay connection was checked, and no real provider transaction or public webhook delivery was tested. ASP.NET/PostgreSQL compilation and integration remain unverified because of the documented environment restrictions.

## Cash on delivery and manual orders: recording cash

COD and manual orders stay Unpaid until cash is recorded. When you mark one of these orders Delivered, Studio asks whether the cash was received:

- **Yes, cash received** marks it Delivered and Paid, and records when and by which administrator.
- **Not yet** marks it Delivered with **Cash pending**. It appears under Orders → Cash pending and on the Overview, and the order page offers **Mark cash received** for later.

Recorded cash counts as paid revenue in the Overview, Reports and the customer's paid total. There is no undo through Studio, and partial payments are not supported: record cash only for the full order amount.
