# ScoreSync

Google Drive for sheet music — a digital library platform where directors organize ensembles, concerts, and pieces, and musicians read their parts.

## Run & Operate

- `pnpm --filter @workspace/score-sync run dev` — run the frontend (Vite, auto-assigned port)
- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080, served at `/api`)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- **Frontend**: React 19 + Vite, Tailwind CSS v4, shadcn/ui, Wouter (routing), TanStack Query, React Hook Form + Zod
- **Backend**: Express 5, in-memory mock data (Supabase-ready)
- **API contract**: OpenAPI 3.1 (`lib/api-spec/openapi.yaml`) → Orval codegen → typed React Query hooks (`@workspace/api-client-react`) + Zod schemas (`@workspace/api-zod`)
- **Auth**: Session token in localStorage (demo), two roles: `director` and `musician`

## Demo Credentials

| Role | Email | Password |
|------|-------|----------|
| Director | `director@scoresync.app` | `demo` |
| Musician | `musician@scoresync.app` | `demo` |

## Where Things Live

| Path | Purpose |
|------|---------|
| `lib/api-spec/openapi.yaml` | Single source of truth for all API contracts |
| `lib/api-client-react/src/generated/` | Generated React Query hooks (do not hand-edit) |
| `lib/api-zod/src/generated/` | Generated Zod validation schemas (do not hand-edit) |
| `artifacts/score-sync/src/` | React frontend |
| `artifacts/score-sync/src/contexts/AuthContext.tsx` | Auth state (user, token, login/logout) |
| `artifacts/score-sync/src/pages/` | Route-level page components |
| `artifacts/api-server/src/routes/` | Express API route handlers |
| `artifacts/api-server/src/data/mockData.ts` | In-memory seed data (replace with Supabase) |

## Architecture Decisions

- **OpenAPI-first**: All API contracts are defined in `openapi.yaml` first. Never hand-write types — run `codegen` after spec changes.
- **Mock data backend**: All data is in-memory in `mockData.ts`. Sessions are stored in a `Map<token, userId>`. Swap for Supabase when ready.
- **Role-based UI**: Director sees create/manage buttons; Musician sees read-only views. Enforced in frontend via `useAuth()`.
- **Piece viewer pages**: Sheet music pages are generated as SVG data-URIs (placeholder). Replace `buildPlaceholderPageUrl()` in `pieces.ts` with signed URLs from Supabase Storage or R2.
- **Annotations & Versions**: Full data model and API are implemented. Drawing/upload UIs are placeholder-bannered for future implementation.

## Pages

| Route | Description |
|-------|-------------|
| `/login` | Login with email/password; demo credentials shown |
| `/dashboard` | Home: ensemble cards, global stats, recent activity feed |
| `/ensembles/:ensembleId` | Ensemble detail: concerts grid + member roster + stats |
| `/ensembles/:ensembleId/concerts/:concertId` | Concert folder: piece list with metadata |
| `/pieces/:pieceId` | Piece viewer: stacked score pages + tabbed sidebar (Annotations, Version History) |

## Product

ScoreSync gives music directors a single place to upload, organize, and share sheet music with their ensembles. Directors manage ensembles → concert folders → pieces. Musicians can browse their assigned parts and read scores in the built-in viewer. Annotation and version history features are architected and ready for full implementation.

## User Preferences

_Populate as you build._

## Gotchas

- After any change to `lib/api-spec/openapi.yaml`, always run `pnpm --filter @workspace/api-spec run codegen` before using new types.
- The API server must be restarted after code changes (`artifacts/api-server: API Server` workflow).
- Piece page images are SVG data-URIs — they're large strings. For production, replace with CDN/object storage URLs.
- Do not add leaf workspace packages to the root `tsconfig.json` references.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
- See `lib/api-spec/openapi.yaml` for the full API contract
