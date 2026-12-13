# ZOUBA Jewellery & Accessories

A custom React/TypeScript storefront and admin dashboard, with an ASP.NET Core 8 + PostgreSQL production backend source and a runnable local Node/SQLite development backend.

**Status: development release, not launch-ready. Nothing has been published or purchased. Razorpay is implemented but disabled until configured; live mode is locked.** Read `docs/TEST-RESULTS.md` and `docs/LIMITATIONS.md` before deployment.

## Quick start — runnable local version

Install Node 24.13+ (Node 24.22.1 was used). From this project directory:

```sh
npm ci
npm run dev
```

Open the localhost URL Vite prints, normally `http://localhost:5173`. The Vite development plugin starts the local API on loopback port 5080, using a persistent SQLite database in `.local/dev.sqlite`. Stop with Ctrl+C. Do not run a separate fallback API simultaneously. This fallback is development-only and does not replace the production architecture.

To build the frontend:

```sh
npm ci --prefix apps/web
npm run build
```

To run isolated API tests (creates and deletes its own temporary database):

```sh
npm test
```

### Create a local administrator

Stop the app first. Supply these environment variables in your terminal, then run the command. Use your own email and a unique random password of at least 14 characters. Do not put the password in a tracked file or share it in chat.

```sh
# Set ZOUBA_ADMIN_EMAIL and ZOUBA_ADMIN_PASSWORD in the current shell.
node tools/dev-api.mjs --create-admin
```

To reset a forgotten password for an existing local administrator, stop the app, set the same two variables (the existing email and a new 14+ character password), and run `node tools/dev-api.mjs --reset-admin-password`. It replaces the stored hash and signs out that administrator's existing sessions.

Restart `npm run dev`; visit `/#/account`, sign in, then `/#/admin`. Clear the setup environment variables afterward. The command refuses an existing email; no production or default password is shipped. On Windows PowerShell set variables with `$env:ZOUBA_ADMIN_EMAIL=...` and `$env:ZOUBA_ADMIN_PASSWORD=...` interactively.

Customer registration is under `/#/account`. Orders require sign-in. Enable unpaid manual ordering in Admin → Settings only when testing; it defaults off. All seeded products are marked Demo. No real payment has been collected. Admin → Payments configures Razorpay test/live credentials and COD; see `docs/ADMIN-AND-PAYMENTS.md`.

## Production architecture setup

Requirements: .NET 8 SDK, PostgreSQL 16, Node 24.13+, and optionally Docker Compose. This environment could not build or run .NET/PostgreSQL; validate on a supported machine before deployment.

1. Copy `.env.example` into your private environment settings; **.NET does not automatically load that file**. Export the variables in your shell or use your host's secret manager.
2. Start PostgreSQL. With Docker, set `POSTGRES_PASSWORD` securely then run `docker compose up -d db`. Match this password in `ConnectionStrings__DefaultConnection`.
3. In `apps/api`, restore/build and optionally seed demonstration data. Normal API startup now applies pending migrations automatically; --migrate remains available as a schema-only command:

```sh
dotnet restore
dotnet build
dotnet run -- --migrate
dotnet run -- --seed
```

The seed path defaults to `../../data/demo-products.json` relative to `apps/api`. Never seed demos into a live store. Migrations are in `apps/api/Migrations`; the readable schema is `database/schema.sql`. Use migrations rather than manually applying both.

4. Set `ZOUBA_ADMIN_EMAIL` and `ZOUBA_ADMIN_PASSWORD`, then run `dotnet run -- --create-admin` once. Clear those variables afterward.
5. Start `dotnet run` using the URL in `.env.example`. In another terminal start the frontend with **ZOUBA_BACKEND=dotnet** set, then `npm run dev` from the project root. This disables the fallback API; Vite proxies to ASP.NET.
6. For same-origin production, run the frontend build and copy `apps/web/dist/*` into `apps/api/wwwroot/`, then `dotnet publish -c Release`. Set Production environment, HTTPS origin, database credentials and persistent Data Protection key storage. See `docs/DEPLOYMENT.md`.

## What is included

- Branded responsive homepage, shop filters/sorting/pagination, product detail, persistent bag, authenticated manual checkout and order history.
- Registration, login/logout, password hashing, server-side admin access checks, products/stock/archiving, orders/status transitions, paid-revenue summary and store settings.
- Configurable WhatsApp enquiries with SKU, quantity and product URL; opening WhatsApp does not create an order.
- Admin-editable branding, homepage, contacts, policies and shipping. Razorpay configuration with write-only secrets, server order creation, signature/capture verification and signed webhook handling. COD/manual payment modes.
- CSV catalogue template, reproducible demo seed, PostgreSQL migrations and setup/API/deployment notes.

## Structure

- `apps/web`: React + TypeScript + Vite; bundled styles and demo stock photography.
- `apps/api`: ASP.NET Core minimal REST API, EF Core models/migrations.
- `database`: PostgreSQL schema and database guidance.
- `tools`: development SQLite API (Node built-ins only).
- `tests`: isolated fallback API integration tests.
- `data`: demo catalogue and real-product CSV template.
- `docs`: architecture, API, deployment, test evidence and launch limitations.

Original uploaded screenshots are not bundled. The logo is a vector conversion of Typography Option 1 from the Droot.Creative logo designs (see `docs/IMAGE-CREDITS.md`). All other photographs are free-licence Unsplash stock photos illustrating the Demo catalogue; they do not show ZOUBA inventory. Sources are listed in `docs/IMAGE-CREDITS.md`. Replace them with original product photos before launch.

## Payment configuration

See `docs/ADMIN-AND-PAYMENTS.md` for exact admin setup, secret handling, Razorpay test steps, live-mode restrictions and operational limitations. Do not enable live mode or enter live keys into this development preview.

## Neon / DefaultConnection

The API now accepts `ConnectionStrings:DefaultConnection` (environment name `ConnectionStrings__DefaultConnection`). The old Store name remains a fallback. Put your real connection string in private server configuration; the provided database password is not embedded in this source. Preserve SSL Mode=VerifyFull and Channel Binding=Require.

On startup, Database__AutoMigrate=true applies pending EF migrations and creates the initial Settings row before serving requests. No demo products or default admin are inserted. For Neon, runtime uses your pooled endpoint; migrations use a direct endpoint. An explicit ConnectionStrings__Migrations overrides the migration connection; otherwise the standard Neon -pooler hostname is normalized to its direct equivalent without changing credentials or TLS. See docs/DATABASE-SETUP.md.
