# Deployment and launch

No hosting/domain purchase or deployment has been performed. No provider pricing or free-tier availability is assumed.

1. Verify the .NET build and migrations on a supported development machine; run PostgreSQL integration/concurrency/auth tests before any launch.
2. Replace every Demo item with your real catalogue. Use data/catalogue-template.csv to gather verified fields. The CSV is a data-entry template, not an implemented bulk importer; enter products through admin or add a reviewed import tool.
3. Supply original logo/product images with commercial rights. The current logo SVGs are converted from the designer's presentation PDF; replace /assets/logo.svg, /assets/logo-light.svg and /favicon.svg with the designer's official vector exports.
4. Approve business identity, support contact, WhatsApp number, shipping/serviceability, taxes, returns, privacy and terms. Policy copy is editable through Admin → Settings.
5. Build React and copy dist into ASP.NET wwwroot; publish ASP.NET. Use a Linux host/container supporting .NET 8 and PostgreSQL. Sites hosting is not used because this architecture requires an ASP.NET process and database.
6. Run migrations as an explicit deployment step using a limited migration account, then use a least-privilege runtime database account. Do not seed demos. Create your admin out-of-band; remove setup credentials from the environment.
7. Use a managed database or private PostgreSQL service, HTTPS reverse proxy, exact Store__Origin, Production environment, persistent Data Protection keys, database backups, key backups, monitoring and log retention. Configure forwarded headers only for known reverse proxies. Set request/body/time limits.
8. Verify anonymous and customer admin denial, order ownership, actual stock contention, cancellation restoration, restart persistence and log privacy against staging. Include mobile/keyboard/screen-reader and browser testing.
9. Follow ADMIN-AND-PAYMENTS.md. Save test credentials securely through Admin → Payments and exercise real test-mode checkout and public webhook delivery before any live approval. Keep live mode locked. Persist and protect Data Protection keys outside wwwroot. Manual/COD remain Unpaid until a separate auditable settlement workflow is built. Refunds/reconciliation require separate operations.
10. Implement clean URL routing, product-specific SEO metadata/canonical URLs, sitemap and factual Product JSON-LD only after a real domain and verified catalogue exist. Hash routes currently limit search indexing; do not expect organic Google product discovery from this development release.

Use a current supported .NET runtime at launch; check the vendor's support lifecycle when deploying. Host/database/domain costs and payment-provider terms require separate evaluation and approval.
