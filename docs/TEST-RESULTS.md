# Verification report — 24 October 2026

## Passed

- React TypeScript type check and Vite production build (Vite 6.4.5, React 19, Node 24.22.1).
- 11 isolated integration test groups against **tools/dev-api.mjs (SQLite fallback)**:
  1. Catalogue, SKU search, categories, prices, sorting, pagination and no-result responses.
  2. Anonymous admin/order API denial.
  3. Registration validation, customer login, role enforcement and private /me endpoint.
  4. Administrator login and manual-order configuration.
  5. Indian PIN/address input rejection.
  6. Insufficient stock rejection without inventory mutation.
  7. Server pricing despite tampered browser totals, Unpaid status, order history and idempotent retry.
  8. Cancellation restores stock only once; unpaid requests do not inflate paid sales.
  9. Admin product price/image-path validation, update and archiving.
  10. Category rename updates catalogue filtering.
  11. Cross-origin mutation denial and disabled payment endpoint.

The tests create their own temporary database and random test passwords. No real customer data, live payment or public store is used.

## Browser observations

Using the managed local preview, observed the homepage and shop, added Demo Ruby Jhumka to the bag, updated quantity from 1 to 2, saw total change from ₹899 to ₹1,798 and verified the bag persisted after reload. The initial preview API connection issue was fixed by previewing the entire monorepo so frontend and local API run together.

A subsequent browser interaction was blocked by the browser URL policy, so browser tests stopped. Product gallery interactions, admin UI forms, browser checkout, full keyboard/accessibility checks and mobile viewport/device tests are **not verified**. Responsive CSS is implemented, but this is not a substitute for device QA.

## Environment blockers / not passed

.NET 8.0.426 SDK was downloaded and `dotnet --info` ran. SDK extraction reported unsupported ownership changes; files were available. Build tools then failed before source compilation with process inspection errors (`Unable to retrieve the specified information about the process or thread` / `Process has exited`). Both CLI build and direct MSBuild attempts failed. Thus no successful ASP.NET compilation is claimed.

PostgreSQL was absent; package installation failed on unsupported setgroups/setuid operations. Docker was absent. PostgreSQL migration, snapshot, schema, seed and production authentication/order integration tests were not executed.

The SQLite tests prove the local fallback behavior only. They do not establish ASP.NET/PostgreSQL equivalence, production security, concurrency guarantees or deployment readiness.

## Repeat

```sh
npm ci
npm ci --prefix apps/web
npm run build
npm test
```

Run the .NET/PostgreSQL setup and additional staging checks in README.md and DEPLOYMENT.md on a supported machine before launch.

## 25 October 2026 — admin configuration and Razorpay update

The TypeScript/Vite production build passes. All **23 automated test groups pass**: 13 SQLite API integration groups and 10 payment security/service groups. New checks cover admin-only configuration, masked responses, encrypted storage, preserved/cleared secrets, test/live validation, disabled mode rejection, unpaid COD, provider order reuse, pending-credential rotation protection, forged callbacks, capture-state verification, raw-byte webhook HMAC/replay handling and provider amount/currency/order mismatch.

Razorpay responses in payment tests are synthetic mocks. No real Razorpay account was accessed, no real/test provider transaction was performed and no money was collected. A real staging webhook is not verified. The .NET/PostgreSQL limitations above remain. Admin UI rendering was built/type-checked but authenticated browser interaction is not claimed.

The refreshed browser preview loads the protected /#/admin entry point and correctly requires sign-in. A preview-only HTTP incompatibility in crypto.randomUUID was fixed using cryptographic getRandomValues as a fallback for checkout request IDs. No admin authentication bypass or default password was added.

## Automatic PostgreSQL initialization update

Added DefaultConnection support, direct Neon migration connection selection, an advisory-locked migration startup step and idempotent initial Settings insertion. No private connection string is written into the project. This C# change is **not compiled or integration-tested** because of the existing runtime limitations. No supplied Neon database was contacted or modified. Existing Node tests exercise the SQLite fallback, not this bootstrap.
