# ScoreSync: Consistent Collaboration for Music Ensembles

ScoreSync gives directors, section leaders, and musicians one shared place to work from the same score and rehearsal feedback. It keeps comments attached to the relevant music, so guidance remains consistent across sections even when players use different parts or miss a rehearsal.

## Live Demo

- Live app: https://scoresync-kc66.vercel.app
- Demo video: https://youtu.be/Wd9l-AXNy98

## Build Week: How We Used Codex and GPT-5.6

Kathy Chen is the student builder and creator. She designed ScoreSync and used Codex/GPT-5.6 throughout iterative work on product planning, schema and RLS design, API and frontend implementation, migrations, testing, production debugging, and deployment. Lei Huang is the parent/guardian and official entrant.

During the submission period, under Lei Huang’s own OpenAI/Codex account, Codex/GPT-5.6 implemented and verified annotation search and navigation. Kathy made the product and design decisions and manually tested the role workflows; ScoreSync was not fully AI-built.

Parent-account contribution commit: `TODO: <commit-hash>`

## The Problem

Rehearsal communication often splits across marked-up PDFs, group messages, and spoken instructions. Players on different parts—or those who miss a rehearsal—can receive different versions of a note, lose track of which score is current, or be unsure whether feedback applies to their section.

## What ScoreSync Does

- Supports director, section-leader, and musician roles with role-appropriate workflows.
- Keeps private official parts and conductor scores with concert participation and part assignments.
- Lets users add personal or shared text and symbol annotations directly on music.
- Lets directors disseminate relevant annotations to the right parts or sections, including shared placement across different PDFs.
- Lets musicians submit suggestions for section leaders or directors to approve or disregard.
- Lets users search annotations they can already view by annotation text or measure number.

## Tech Stack

React, TypeScript, Vite, Node.js, Express, Supabase Auth, Postgres, Storage, and Row Level Security (RLS), PDF.js, Drizzle ORM, OpenAPI, Vercel, and Render.

## Security and Access Model

Official PDFs are stored privately and delivered through short-lived signed URLs. The API applies role-aware access rules, while Supabase RLS protects data and Storage access so each user can access only the ensembles, parts, and annotations available to their role.

## Local Development

The deployed app is the recommended path for judging. Local development is secondary and requires a configured Supabase project, all required migrations in [`supabase/migrations`](supabase/migrations), and the necessary local environment variables. Run the API and frontend from separate terminals with `pnpm --filter @workspace/api-server run dev` and `pnpm --filter @workspace/score-sync run dev` after following the deployment and environment guidance in [`docs/deployment.md`](docs/deployment.md). This repository does not provide a one-command local demo.

## Verification

- `pnpm typecheck`
- API production build: `pnpm --filter @workspace/api-server run build`
- Frontend production build: `pnpm --filter @workspace/score-sync run build`
- Role-flow test: verify director, section-leader, and musician access; annotation sharing/placement; suggestion review; and annotation search visibility.

## Judge Testing

The live app requires an account. For the complete director → section leader → musician workflow, please use the demo video above; no credentials are included in this repository.
