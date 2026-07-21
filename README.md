# ScoreSync
OpenAI Build Week Hackathon

## Build Week contribution

Added annotation search in the PDF piece viewer: users can search annotations already visible to them by note text or measure number, which filters both the sidebar and PDF markers. Codex was used to integrate the feature with the existing permission and visibility filters, then verify it with the repository typecheck and production build.

## Persistent library setup

ScoreSync uses Supabase Auth for accounts and Supabase Postgres for the ensemble
library. Apply [`supabase/migrations/202607170001_library_persistence.sql`](supabase/migrations/202607170001_library_persistence.sql)
in the Supabase SQL editor (or through the Supabase CLI) before starting the API.

Configure these server secrets, in addition to the existing frontend variables:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY` (the API uses this with each caller's JWT so RLS applies)
- `SUPABASE_SERVICE_ROLE_KEY` (JWT/profile verification only; never expose it to the browser)
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for the Vite app

Run the API with `pnpm --filter @workspace/api-server run dev` and the app with
`pnpm --filter @workspace/score-sync run dev` (the Vite environment also
requires `PORT` and `BASE_PATH`, as documented in `replit.md`).

### Repeatable demo data

1. Create one Director account and one Musician account through the app; this creates their `profiles` rows.
2. In the SQL editor, run [`supabase/seed.sql`](supabase/seed.sql), then call the shown `seed_scoresync_demo(director_uuid, musician_uuid)` function with those profile IDs.

The seed deletes and recreates only the marked demo ensemble for that director.
It stores no passwords or credentials.

### Manual verification

1. Sign in as the director, create an ensemble, concert, and piece; refresh each page and confirm it remains.
2. Sign in as the musician, confirm only the seeded/shared ensemble is listed and creation controls are absent.
3. Call a create endpoint with a musician token (or try a different ensemble ID) and confirm it returns `403` or `404`.
4. Confirm dashboard, ensemble, concert, and piece navigation work after applying the migration.
