# Deploying Smart IAQ to Vercel

The app deploys as **one Vercel project** (Vercel **Root Directory = `Backend`**):
the Express API and the built React SPA are served by a single serverless function (`api/index.js`),
which uses MongoDB Atlas as its database.

## How it fits together

| File | Purpose |
| --- | --- |
| `Backend/vercel.json` | Build settings: installs Frontend + Backend deps, runs `vite build`, copies `Frontend/dist` to `Backend/dist` as `outputDirectory`, serves static assets via Vercel CDN, and rewrites `/api/*` to `api/index.js` (bundling `server/**`). |
| `Backend/api/index.js` | Vercel entry point. Creates the Express app once per warm instance (connects to MongoDB, removes legacy preview data, ensures catalog/admin, then serves `/api/v1/*`, the built SPA from `Frontend/dist`, and `index.html` fallback for client routes). |
| `Backend/server.js` | Unchanged local/self-hosted entry (`npm run dev` / `npm start`). |
| `Backend/.vercelignore` | Keeps local-only files out of the upload (`.data`, `.env`, logs, scripts, `node_modules`). |
| `Backend/env.example` | Template of all environment variables to add in Vercel. |

## One-time setup

1. **MongoDB Atlas**
   - Create a free cluster and a database user (user must have read/write on the database).
   - **Network Access → Add IP Address → Allow access from anywhere (`0.0.0.0/0`)**.
     Vercel functions have no fixed egress IP, so the dashboard allowlist must either be `0.0.0.0/0`
     or the Vercel region's NAT IPs. Without this, Atlas rejects every TLS connection with
     `tlsv1 alert internal error (SSL alert number 80)` — exactly what happened from this machine
     with `106.192.249.171`, which was not on the allowlist.
   - The cluster must be **running** (free clusters pause after ~60 days of inactivity; a paused
     cluster also refuses connections).

2. **Vercel project**
   - Import the repository, set **Root Directory** to `Backend`.
   - Framework preset: *Other* (the `vercel.json` already sets `framework: null`).
   - Node.js version: **22.x** (Project → Settings → General).

3. **Environment Variables** (Production and Preview) — see `env.example`:

   | Key | Notes |
   | --- | --- |
   | `MONGODB_URI` | `mongodb+srv://USER:PASS@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority` |
   | `MONGODB_DB_NAME` | `smart_iaq` (optional, defaults to `smart_iaq`; the URI path is ignored) |
   | `JWT_SECRET` | 32+ random characters (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
   | `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Admin account created/updated on first request; password ≥ 16 chars with letters + numbers |
   | `NODE_ENV` | `production` |
   | `APP_URL` | `https://<your-project>.vercel.app` |
   | `PRODUCT_PRICE_INR` | `8999` |
   | `RAZORPAY_*`, `RESEND_API_KEY`, `TWILIO_*`, `VAPID_*` | Optional — features stay disabled until configured |

   `PORT` is not needed on Vercel.

4. **Deploy** — `vercel --prod` from `Backend/`, or push to the connected Git branch.

## After deploy

- `GET https://<project>.vercel.app/api/v1/health` must return
  `{ "status": "ok", "dbEngine": "mongodb", "database": "smart_iaq" }`.
  If `dbEngine` is `local_document_store`, `MONGODB_URI` could not be reached — in production the
  server now fails fast instead of silently using the ephemeral local store.
- Open `https://<project>.vercel.app` — the storefront loads and client-side routes (e.g. `/orders`)
  return the SPA.

## Local pre-flight (run before pushing)

```powershell
cd Frontend; npm install; npm run build # builds Frontend/dist (SPA + PWA service worker)
cd ../Backend; npm install              # installs API deps, incl. mongodb
npm run jwt:secret                      # writes a 32-byte JWT_SECRET into Backend/.env if blank
npm run lint                            # syntax-checks every server + frontend module
npm run db:check                        # confirms MONGODB_URI in Backend/.env is reachable
```

`Backend/.env` is git-ignored; the keys the server reads are listed in `Backend/env.example`
(alongside the keys stored in your local `.env`: MongoDB, JWT, admin, VAPID).
`GEMINI_API_KEY` in `.env` is unused by the server (no server-side Gemini calls) and can be left out of Vercel.

## Loading demo data into Atlas

The seed script reads `Backend/.env`, so run it locally against Atlas (after the Atlas allowlist
includes your current IP) or with the env vars exported:

```powershell
cd Backend
$env:MONGODB_URI = 'mongodb+srv://USER:PASS@cluster0.xxxxx.mongodb.net/'
$env:MONGODB_DB_NAME = 'smart_iaq'
npm run seed
```

It is idempotent and fills all 11 collections (`users`, `devices`, `pairingtokens`, `readings`,
`alerts`, `passwordresettokens`, `operationallogs`, `pushsubscriptions`, `products`, `orders`,
`supporttickets`) without touching the admin account or non-demo data.

`npm run db:check` prints the cluster status and the document count of every collection in the
database pointed to by `MONGODB_URI` — use it to confirm what is stored in Atlas.

## Notes / limitations

- The local document store (`Backend/.data`) is **not** used in production; the production server
  throws if MongoDB cannot be reached.
- Rate limiting is in-memory per serverless instance (fine for a single demo deployment).
- Background order expiry runs once per cold start; the store's checkout expiry is also enforced
  when orders are read.
- `dotenv` prints a one-line banner in local logs; it is harmless.
