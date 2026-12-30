# ZOUBA: notes for Claude sessions

A jewellery storefront plus the "Studio" admin. The React + TypeScript + Vite app lives in `apps/web`. The **Node API** is `tools/dev-api.mjs`, which uses only Node built-ins plus `node:sqlite`; it's what the live store runs. `apps/api` is an unfinished ASP.NET + PostgreSQL backend: it is not built or deployed, and recent features exist only in the Node API (see `docs/LIMITATIONS.md`).

## Run, test, build
- Use Node 22.13+ (24 recommended); `node:sqlite` is required. `npm ci`, then `npm ci --prefix apps/web`.
- `npm run dev`: Vite on 5173. The Vite plugin also starts the API on 127.0.0.1:5080 (`PORT`), with the database in `.local/dev.sqlite`.
  - Editing `tools/dev-api.mjs` makes Vite reload its config and import the API again, which crashes with EADDRINUSE on 5080. Restart `npm run dev` after API edits.
- `npm test`: Node test runner. `tests/api.test.mjs` starts its own API on port 5089 with a temporary database; `tests/meta.test.mjs` and `tests/payments.test.mjs` are unit tests with mocked `fetch`. Tests never contact Razorpay or Meta.
  - Auth and order POSTs are rate-limited to 10/min per IP. Tests that need more requests send `X-Forwarded-For` (the test server sets `ZOUBA_TRUST_PROXY=1`).
- `npm run build`: type check and production build in `apps/web/dist`.
- `npm run build:preview`: static demo build with no backend (`VITE_PREVIEW=1`, `apps/web/src/preview-api.ts`).

## Manual UI testing
- Use a throwaway database rather than `.local/dev.sqlite`:
  1. `ZOUBA_DEV_DB=/tmp/x/test.sqlite ZOUBA_ADMIN_EMAIL=… ZOUBA_ADMIN_PASSWORD=<14+ chars> node tools/dev-api.mjs --create-admin`
  2. Run `npm run dev` with the same `ZOUBA_DEV_DB`, plus `PORT=5081 API_PROXY=http://127.0.0.1:5081`, a free Vite port, and `ZOUBA_DEV_ORIGIN` set to the exact origin you browse. Otherwise POSTs get 403 "Origin denied".
- Headless Chrome needs `--use-angle=swiftshader --enable-unsafe-swiftshader` to render the 3D hero (`apps/web/src/store/jewel3d.ts`). Without WebGL it falls back to a photo.

## Deploy (Railway)
- Railway project **zouba-test**, service **zouba-store**, environment production. Live at https://zouba-store-production.up.railway.app. `railway.json` builds the web app and starts `node tools/dev-api.mjs`, which also serves `apps/web/dist` (`ZOUBA_STATIC_DIR`).
- A persistent volume is mounted at `/data`:
  - database: `ZOUBA_DEV_DB=/data/zouba.sqlite`
  - uploads: `/data/uploads`, kept beside the database
  - Redeploys keep both.
- The admin account comes from the `ZOUBA_BOOTSTRAP_ADMIN` / `ZOUBA_ADMIN_EMAIL` / `ZOUBA_ADMIN_PASSWORD` Railway variables. Stored secrets are encrypted with `ZOUBA_CONFIG_KEY`. Never print or commit their values.
- Deploy with `railway up --detach --service zouba-store`, then poll `railway deployment list`. Deploy only when the owner asks.

## Conventions and data
- **Images:**
  - Photos are WebP. Each bundled photo in `apps/web/public/assets` has a 600px `-sm.webp` twin; product photos also have a `-feed.jpg` for Meta, which rejects WebP.
  - Admin uploads are shrunk in the browser (`shrinkImage` in `apps/web/src/lib.ts`), and the uploader stores `-sm` and `-feed` copies via `POST /api/admin/uploads?of=<hex>&variant=…`.
  - Use `responsive()` / `Media sizes=…` from `apps/web/src/store/ui.tsx` for new photo slots.
- **Guest checkout:** guests send a random `guestKey`; only its SHA-256 hash is stored on the order. Strip `guestKeyHash` and `tracking` before returning orders (`publicOrder` in `tools/dev-api.mjs`).
- **Meta ads** (`tools/meta-capi.mjs`, `apps/web/src/store/meta.ts`, `docs/MARKETING.md`):
  - Graph API v27.0.
  - Events go from both the browser and the server with a shared `event_id`, and only after the cookie consent banner is accepted.
  - The access token is encrypted and write-only.
- **Delhivery** (`tools/delhivery.mjs`, `apps/web/src/admin/Shipping.tsx`): in Live mode, booking creates real, charged parcels. Tests and manual runs use a stand-in through `ZOUBA_DELHIVERY_URL`. PIN checks fail open. An `order.booking` without `order.shipment` means Delhivery gave no clear answer: look it up before booking again.
- **Demo products:** a database with no products gets the 12 stock-photo demos from `data/demo-products.json`, unless `ZOUBA_DEMO_PRODUCTS=0`. Set it on a real store (e.g. Hostinger) so it starts empty. Products can only be switched off in Studio, not deleted.
- **Categories** are records in the `categories` table (with SKU prefixes). Collection tiles match them ignoring case (`sameName` in `store/ui.tsx`). Live products use "Bangles and Bracelets" with a capital B.
- **Photos and logo:** product and model photos are free Unsplash stock (`docs/IMAGE-CREDITS.md`) and do not show ZOUBA inventory. The logo SVGs are converted from the designer's PDF (Droot.Creative, Typography Option 1).
- **Payments:** Razorpay is in test mode, and live mode is locked unless `ZOUBA_ALLOW_LIVE_PAYMENTS=true`. Cash on delivery and manual orders become Paid when an admin records the cash.
