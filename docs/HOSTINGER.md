# Hosting on Hostinger (zouba.in)

The whole store runs on Hostinger: the shop, Studio, the database and uploaded photos. Nothing points to Railway.

## What the plan must have

- A plan with **Node.js Web Apps** (Business or Cloud web hosting) or a VPS. Basic shared hosting runs only PHP and cannot run this store.
- **Node.js 22 or 24.** The store needs Node 22.13 or newer for its built-in SQLite database.

## Database and storage

- **No MySQL database is needed.** The store keeps its data in one SQLite file, and uploaded photos and videos in a folder beside it. Both are created automatically on first start.
- **Keep them outside the app folder**, for example in `/home/<your-hostinger-user>/zouba-data/`. Hostinger replaces the app folder on every redeploy, so data kept inside it would be lost.
- Back up that folder regularly (hPanel → Files → Backups, or download it).

## App settings in hPanel

| Field | Value |
| --- | --- |
| Source | GitHub repository `karthikrajt/zouba`, branch `main` (or upload a zip) |
| Node.js version | 22.x or 24.x |
| Install command | `npm ci` (default `npm install` also works) |
| Build command | `npm run hostinger` (hPanel hides scripts that call `npm run build`; this runs the same steps as `build:host`) |
| Framework preset | Other |
| Start command / entry file | `npm start` (entry file `tools/dev-api.mjs`) |
| Output directory, if asked | leave empty (the Node server serves `apps/web/dist` itself) |

## Environment variables

| Name | Value |
| --- | --- |
| `ZOUBA_HOST` | `0.0.0.0` |
| `ZOUBA_STATIC_DIR` | `apps/web/dist` |
| `ZOUBA_DEV_DB` | `/home/<your-hostinger-user>/zouba-data/zouba.sqlite` |
| `ZOUBA_UPLOAD_DIR` | `/home/<your-hostinger-user>/zouba-data/uploads` |
| `ZOUBA_DEMO_PRODUCTS` | `0` (the store starts empty) |
| `ZOUBA_TRUST_PROXY` | `1` |
| `ZOUBA_SECURE_COOKIE` | `1` |
| `ZOUBA_DEV_ORIGIN` | `https://zouba.in,https://www.zouba.in` |
| `ZOUBA_CANONICAL_HOST` | `zouba.in` (sends `www.zouba.in` to `https://zouba.in`) |
| `ZOUBA_BOOTSTRAP_ADMIN` | `1` |
| `ZOUBA_ADMIN_EMAIL` | the owner's admin email |
| `ZOUBA_ADMIN_PASSWORD` | a private password of 14+ characters (type it in hPanel only) |
| `ZOUBA_CONFIG_KEY` | a private random key: 32 random bytes in base64, e.g. from `openssl rand -base64 32`. Keep a safe copy: if it changes, saved Razorpay and Meta secrets must be entered again. |

Do not set `PORT`: Hostinger assigns it and the store reads it automatically.

## Domain and HTTPS

1. Attach `zouba.in` to the app in hPanel; if the domain is registered elsewhere, point its nameservers to Hostinger.
2. Turn on the free SSL certificate for `zouba.in` and `www.zouba.in`.
3. Redirect HTTP to HTTPS (Security → SSL → Force HTTPS). hPanel has no www-to-apex redirect for a Node.js web app, so the store does it itself when `ZOUBA_CANONICAL_HOST=zouba.in` is set.

## After the first deploy

1. Open `https://zouba.in/api/health`; it should answer `{"status":"ok",...}`.
2. Open `https://zouba.in/#/account`, sign in with the admin email, then go to `/#/admin`.
3. In Studio: add categories and products, fill in Settings (contacts, shipping, policies), Payments (Razorpay test keys first) and Marketing (Meta Pixel).
4. In the Razorpay dashboard, set the webhook URL to `https://zouba.in/api/payments/webhook` (event `payment.captured`).
5. In Meta Commerce Manager, the catalogue feed URL is `https://zouba.in/api/feeds/meta-catalog.xml` (or `.csv`; add only one).
