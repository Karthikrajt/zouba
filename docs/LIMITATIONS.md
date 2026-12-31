# Scope and remaining work

This is a functional local development release with a production backend source scaffold, not a finished production store.

## Implemented and runnable locally

Homepage and supplied branding, catalogue/search/category/price/sort/pagination APIs, persistent cart, product detail, customer registration/login/logout/order history, manual checkout, admin product create/edit/archive/stock, order details/lifecycle, low-stock counts, paid-only revenue summary, configurable shipping/WhatsApp, draft policies.

## Not completed

- ASP.NET/PostgreSQL build, migration execution and integration testing: environment blocks process inspection and PostgreSQL installation. Source supplied but not verified.
- Real Razorpay test/live transactions and public webhook delivery have not been exercised. Server order creation, callback/capture verification, raw webhook verification and encrypted admin configuration are implemented and tested with mocks. Reconciliation/refund tooling and automatic pending-order expiry are not implemented.
- Uploads (Node API only): images and videos are stored on local disk beside the database (`ZOUBA_UPLOAD_DIR`). On a host without a persistent volume they are lost on every redeploy, together with the SQLite data. There is no resizing, compression or virus scanning; types are checked from file bytes and sizes are capped. Unused uploads are not cleaned up.
- Bulk CSV import. Categories are managed in Studio (create with an SKU prefix and cover photo, rename, delete when unused); a category appears in the shop once it has an active product.
- Account-detail editing, saved address books, self-service email password recovery and email verification. Recovery clearly reports that no email was sent. A secure support identity-verification/reset procedure must be implemented before launch.
- New page structures and arbitrary layout editing are not included. Policies, homepage copy and media, the About page, branding, contacts and shipping are editable in Studio, and product, homepage and About photos and videos can be uploaded.
- Automated email/SMS order notifications, refund execution, partial or disputed cash settlement and advanced charts/export reports.
- Clean URL SEO, product-specific metadata/canonical URL, sitemap and Product structured data. Do not submit demonstration listings to search engines.
- Verified tax/serviceability/business compliance settings. Policy details need owner/legal review.
- Full mobile device, keyboard/screen-reader, production database load/concurrency, penetration and accessibility audit.

## Design and sample data

12 demo entries are supplied rather than inventing a real 20–50 product catalogue. The logo is a vector conversion of the approved Droot.Creative design (Typography Option 1); official designer files should replace it. Product and homepage photos are free-licence Unsplash stock images (see IMAGE-CREDITS.md) showing jewellery that is not ZOUBA inventory; product pages label them as stock photos. Demo stock (10), prices, names and popularity are only fixtures. No materials, dimensions, reviews, sales statistics, sensitivity or delivery claims are fabricated as real facts. All products clearly say Demo; development banners remain visible. Replace assets with original high-resolution images before launch.

The local fallback's SQLite schema/auth implementation is different from ASP.NET/PostgreSQL and must not be publicly deployed. Its passing tests do not prove the production backend passes the same tests.

## Node API only (December 2026)

Uploads (with small and catalogue copies), managed categories with SKU prefixes, the Customers list, cash-received recording, guest checkout, the Meta catalogue feed, Pixel and Conversions API, Google Analytics, and Studio user management are implemented in the Node API (`tools/dev-api.mjs`), which the hosted test store runs. The ASP.NET/PostgreSQL backend in `apps/api` has not been updated for them.

Delhivery shipping is also Node API only. Not included: courier charges at checkout, cash on delivery through Delhivery, customer return pickups, failed-delivery instructions and webhooks (tracking is fetched about every half hour instead). It is tested against a stand-in, not yet with a real Delhivery account.
