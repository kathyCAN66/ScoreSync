---
name: Supabase auth architecture
description: How ScoreSync auth is wired — Supabase client locations, env vars, profiles table, JWT flow.
---

## Rule
Login/logout/signup are handled entirely client-side via `@supabase/supabase-js`. The backend never sees passwords — it only verifies Supabase JWTs using the service-role client.

## Frontend (artifacts/score-sync)
- `src/lib/supabase.ts` — creates anon-key client from `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY`
- `src/contexts/AuthContext.tsx` — `onAuthStateChange` is the single source of truth; fetches role from `profiles` table on every session event; uses `setAuthTokenGetter` so every API client call gets the Supabase JWT as `Authorization: Bearer`
- `src/pages/login.tsx` — Sign in / Create account toggle; sign-up collects name + role (Director/Musician card picker)

## Backend (artifacts/api-server)
- `src/lib/supabase.ts` — creates service-role client from `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`; `autoRefreshToken: false, persistSession: false`
- `src/middleware/requireAuth.ts` — calls `supabase.auth.getUser(token)` to verify JWT, then queries `profiles` for name/role; attaches `req.user`; applied globally in `routes/index.ts` (health route is exempt)
- `src/routes/auth.ts` — only `GET /api/auth/me` remains; login/logout removed (Supabase handles them)

## Env vars
| Secret | Used by |
|--------|---------|
| `VITE_SUPABASE_URL` | Frontend Vite build |
| `VITE_SUPABASE_ANON_KEY` | Frontend Vite build |
| `SUPABASE_URL` | API server (same value as VITE_SUPABASE_URL) |
| `SUPABASE_SERVICE_ROLE_KEY` | API server only — never expose to browser |

## Supabase SQL (profiles table)
```sql
create table public.profiles (
  id uuid references auth.users(id) on delete cascade primary key,
  email text not null, name text not null,
  role text not null check (role in ('director', 'musician')),
  avatar_url text, created_at timestamptz default now()
);
alter table public.profiles enable row level security;
create policy "read own" on public.profiles for select using (auth.uid() = id);
create policy "update own" on public.profiles for update using (auth.uid() = id);
create policy "insert own" on public.profiles for insert with check (auth.uid() = id);
```
Profile is inserted by the frontend at sign-up time (not via a DB trigger).

**Why:** Service-role key bypasses RLS, so the backend can always read any profile for JWT verification without RLS conflicts. The anon key is safe to ship in the browser bundle.
