# ScoreSync public deployment

ScoreSync is a pnpm workspace with two deployable applications:

- `artifacts/score-sync`: Vite/React frontend for Vercel.
- `artifacts/api-server`: Express API for Render.

The frontend sends its generated `/api/*` requests to `VITE_API_ORIGIN` when
that value is set. When it is unset, local development is unchanged: Vite
proxies `/api` to `API_ORIGIN`, which defaults to `http://127.0.0.1:3001`.

## Vercel: frontend

Create a Vercel project connected to this repository. Use these settings:

| Setting | Value |
| --- | --- |
| Framework Preset | Vite |
| Root Directory | repository root (leave it as `.`) |
| Install Command | `pnpm install --frozen-lockfile` |
| Build Command | `pnpm --filter @workspace/score-sync run build` |
| Output Directory | `artifacts/score-sync/dist/public` |

The frontend directory includes `vercel.json`, which rewrites client-side
routes to `index.html` so direct links such as `/dashboard` work.

Set these Vercel environment variables for the Production environment before
building:

| Variable | Purpose |
| --- | --- |
| `VITE_API_ORIGIN` | Public HTTPS origin of the Render API, with no path (for example, the Render service URL). |
| `VITE_SUPABASE_URL` | Existing Supabase project URL. |
| `VITE_SUPABASE_ANON_KEY` | Existing Supabase anon/publishable key. |

`VITE_*` values are embedded in the built browser bundle. The Supabase anon
key is designed for browser use when Row Level Security is enabled; do not put
a service-role key or any other secret in a `VITE_*` variable.

## Render: API

Create a Render **Web Service** from the same repository. Use these settings:

| Setting | Value |
| --- | --- |
| Runtime | Node |
| Root Directory | repository root (leave it as `.`) |
| Build Command | `pnpm install --frozen-lockfile && pnpm --filter @workspace/api-server run build` |
| Start Command | `pnpm --filter @workspace/api-server run start` |
| Health Check Path | `/api/healthz` |

Render supplies `PORT`; the API listens on `0.0.0.0:$PORT`. Set `NODE_ENV` to
`production`, then set the following service variables:

| Variable | Purpose |
| --- | --- |
| `FRONTEND_ORIGIN` | Exact public Vercel production origin, with no trailing path, query, or fragment. This is the only browser origin allowed by production CORS. |
| `SUPABASE_URL` | Existing Supabase project URL. |
| `SUPABASE_ANON_KEY` | Existing Supabase anon/publishable key; used by request-scoped API calls so Supabase RLS applies. |
| `SUPABASE_SERVICE_ROLE_KEY` | Existing Supabase service-role key; server-only. |
| `LOG_LEVEL` | Optional; defaults to `info`. |

Do not set `PORT` manually on Render. If the Vercel domain changes, update
`FRONTEND_ORIGIN` on Render and redeploy the API. The API uses bearer tokens,
not cross-origin cookies, so no CORS credentials setting is required.

## Environment-variable safety reference

### Frontend public values (Vercel only)

- `VITE_API_ORIGIN`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

These are intentionally public build-time configuration. They must never
contain a service-role key, database credential, or any private Storage/admin
credential.

### API service configuration (Render only)

- `PORT` — supplied by Render; required at runtime.
- `NODE_ENV=production`
- `FRONTEND_ORIGIN`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `LOG_LEVEL` — optional.

### Server secrets — never commit or expose to the browser

- `SUPABASE_SERVICE_ROLE_KEY`

`DATABASE_URL` is used only by the standalone `@workspace/db` package and is
not imported by the deployed Express API. Do not configure it for this API
unless a future server change actually imports that package; if it is ever
used, treat it as a server secret and never expose it in a `VITE_*` variable.

### Local-only development configuration

- `API_ORIGIN` — optional Vite development-proxy target; defaults to
  `http://127.0.0.1:3001`.
- `PORT` — optional frontend dev/preview port; defaults to `5173`.
- `BASE_PATH` — optional Vite base path; defaults to `/`.

Keep all real values in the hosting providers' encrypted environment-variable
settings or untracked local `.env` files. This repository intentionally does
not include a populated environment file or example keys.

## Supabase Auth and Storage

In Supabase Dashboard, open **Authentication → URL Configuration**:

1. Set **Site URL** to the final Vercel production origin.
2. Add that same origin with a trailing slash to **Redirect URLs**. ScoreSync
   sends email-confirmation redirects to `window.location.origin + "/"`.
3. If you use Vercel preview deployments for testing auth, add each specific
   preview URL (with a trailing slash) as a Redirect URL. Do not use a broad
   untrusted wildcard.

The app accesses private Supabase Storage through authenticated, short-lived
signed URLs returned by the API. Keep Storage private and preserve the
existing Supabase RLS policies; neither Storage service credentials nor the
service-role key belong in the frontend.

## Deploy in this order

1. Confirm the required Supabase migrations and private Storage policies are
   already applied to the existing project.
2. Create the Render API service, set its variables except `FRONTEND_ORIGIN`,
   deploy it, and confirm its `/api/healthz` URL returns `{"status":"ok"}`.
3. Create the Vercel project, set the three frontend public variables using
   the Render HTTPS URL for `VITE_API_ORIGIN`, and deploy it.
4. Copy the final Vercel production origin into Render's `FRONTEND_ORIGIN` and
   redeploy the API.
5. Set Supabase Auth Site URL and Redirect URL, then test sign-up, email
   confirmation (if enabled), login, an authenticated API request, and a
   private Storage file download.
