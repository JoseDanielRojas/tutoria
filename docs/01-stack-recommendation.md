# TutorIA: Recommended stack and architecture

Status: **PROPOSAL, pending agreement by both developers** · 2026-12-01

The scope doc (docs/ALCANCE.pdf, section 8) proposes Expo + Next.js + Supabase Edge Functions. I keep most of it and change three things. Each change is marked **CHANGE** with its reason.

## 1. Summary

| Layer | Choice | Notes |
|---|---|---|
| Language | **TypeScript everywhere** (strict) | One language for FE, BE, AI engine and shared contracts |
| Monorepo | **pnpm workspaces + Turborepo** | Fast, cached builds; Claude Code knows it well |
| Student + guardian app | **Expo (React Native) universal app: iOS, Android and Web** with Expo Router | **CHANGE**: one codebase for phone, tablet and browser |
| Admin panel | **Next.js (App Router) + shadcn/ui**, small | Only for platform admins (M12) |
| UI kit (app) | **NativeWind v4 (Tailwind)** + react-native-reusables | Same class names on web and native |
| Data fetching | **TanStack Query** + typed API client generated from contracts | |
| Client state | **Zustand** (session screen state only) | |
| API server | **Node 22 + Hono**, deployed on **Fly.io** | **CHANGE**: instead of Edge Functions for business logic |
| Background jobs | **pg-boss** (queue in the same Postgres) in a worker process | **CHANGE**: no extra vendor; cron included |
| Database | **Supabase Postgres 17** + pgvector + RLS | Kept |
| Auth | **Supabase Auth** for guardians (email, Google, Apple); API-issued tokens for students (PIN on a paired device) | See section 4 |
| Files | **Supabase Storage**, private buckets, short-lived signed URLs | Kept |
| Migrations | **Supabase CLI SQL migrations** (source of truth) + `kysely-codegen` types | RLS is SQL anyway; one source of truth |
| Query builder | **Kysely** (typed SQL) | Thin, explicit, plays well with RLS context |
| Validation and contracts | **Zod** in `packages/contracts`, OpenAPI generated via `@hono/zod-openapi` | The FE/BE handshake |
| LLM | **Claude API** (`@anthropic-ai/sdk`) | Model per task, section 5 |
| Embeddings | **Voyage AI** multilingual model, 1024 dims | Anthropic has no embeddings endpoint; Voyage is the recommended partner. Confirm model in Phase 0 |
| Math checking | **mathjs** (fractions, units, expressions) | Tutor never grades arithmetic by itself |
| Spaced repetition | **ts-fsrs** | FSRS as the scope suggests |
| Push | **Expo Notifications** (FCM/APNs) | Kept |
| Email out | **Resend** (transactional + inbound in Phase 2) | |
| Observability | **Sentry** (app + API) + structured logs (pino) + AI usage table | Kept, plus cost tracking in DB |
| Product analytics | PostHog (optional, no PII, opt-in) | |
| Tests | Vitest (unit/integration), Testcontainers or local Supabase for DB tests, Playwright (web), Maestro (mobile e2e), custom eval runner for the tutor | |
| CI | GitHub Actions: lint, typecheck, test, RLS test, evals on prompt changes | |
| Mobile delivery | EAS Build, EAS Submit, EAS Update (OTA) | |
| Hosting | API + worker on Fly.io (region `iad` or `mia`), Supabase `us-east-1`, Expo web export and Next.js admin on Vercel | Closest regions to Costa Rica |

## 2. CHANGE 1: one Expo universal app instead of Expo + Next.js for students and guardians

The scope asks for the same tutoring experience on phone, tablet and computer, with the same history. With Expo + Next.js you build the tutoring screen (chat, whiteboard, 10 answer controls, drag-to-order, KaTeX, dictation) **twice**. With two developers that is the single biggest cost in the project.

Expo Router renders the same screens to iOS, Android and the web. Platform-specific bits (camera, speech) are isolated behind small adapters (`*.native.tsx` / `*.web.tsx`).

Next.js stays only for the **admin panel** (tables, filters, cost charts) where a desktop web stack is simply faster to build. It can come late in Phase 1.

Trade-off: Expo web is a little less polished than Next.js for SEO pages. The marketing site, if needed, can be a separate static page.

## 3. CHANGE 2: a Node API (Hono) instead of Supabase Edge Functions for business logic

Edge Functions run on Deno with wall-clock limits. TutorIA's core is a long, stateful, streaming tutor loop with tool use, server-side grading, retrieval, and cost metering. A normal Node service is a better fit:

- First-class Anthropic SDK, Voyage, mathjs, ts-fsrs; shared workspace packages import without Deno import maps.
- Long SSE streams and retries without platform time limits.
- Easy local run and testing (Vitest), and the eval runner reuses the same code.
- A clean FE/BE boundary for two developers: **the app talks only to our API**. It never talks to Postgres, Claude or Voyage directly (the scope already requires this for AI).

Supabase is still used for what it is great at: Postgres, Auth, Storage, pgvector, backups. Edge Functions remain an option for tiny webhooks.

## 4. Data access and auth model

- Guardians sign in with Supabase Auth in the app; the app sends the Supabase JWT to our API.
- Students do not need an email. A guardian **pairs a device** ("modo estudiante"); the student picks their avatar and enters a 4-6 digit PIN; the API issues a short-lived student access token and a device-bound refresh token. Guardians can revoke devices. Older students can later get their own login.
- Every API request runs inside a DB transaction with `set local role authenticated` and `request.jwt.claims = {sub, app_role, family_id, student_id}`, so **Postgres RLS enforces family isolation even if the API has a bug** (defense in depth, verified by `supabase/tests/rls_isolation.sql`).
- Workers use the service role and must always filter by `family_id` explicitly.

## 5. AI model routing (configurable in `packages/ai/src/models.ts`)

| Task | Model | Why |
|---|---|---|
| Tutor turns (streaming, tool use) | `claude-opus-5-5`, effort `low` | Best pedagogy and instruction-following; low effort for the < 3 s first-token target. Measure and tune |
| Grading open answers and photo answers, rubric feedback | `claude-opus-5-5`, effort `medium` | Accuracy matters more than speed |
| OCR of photos (incl. handwriting), topic and pillar extraction | `claude-opus-5-5` | Vision quality on handwriting; one call per page |
| Classification: subject detection, email triage, safety pre-screen, session summaries | `claude-haiku-5-5` | The scope asks for a fast, cheap model here |
| Embeddings | Voyage multilingual (1024 dims) | Spanish + English material |

Rules: prompt caching on the stable system prompt + tools; per-turn engine directives go in mid-conversation system messages so the cache is not broken; server-side refusal fallbacks enabled; every call writes a row to `ai_usage`; per-family monthly budget enforced by the API. Any model downgrade for cost must be justified by the eval suite, not by guesswork.

Data use: Anthropic does not train on API data under its commercial terms. Confirm the data-processing terms (and whether zero data retention is needed) during Phase 0 legal review.

## 6. Architecture diagram

```
 Expo app (iOS / Android / Web)         Next.js admin
        |  HTTPS + SSE (JWT)                 |
        v                                    v
 +------------------- apps/api (Hono, Node) -------------------+
 |  auth & claims -> withUserContext(tx) -> modules            |
 |  tutor engine (packages/engine) + AI layer (packages/ai)    |
 +-----------+----------------+----------------+---------------+
             |                |                |
      Supabase Postgres   Supabase Storage   Claude API / Voyage
      (RLS, pgvector,     (private buckets)  (via packages/ai only)
       pg-boss queues)
             ^
             |  jobs: extract, embed, plan, notify, sync, export, delete
       apps/api worker entrypoint (same codebase, separate process)
             |
        Expo Push, Resend, iCal URLs, (Phase 2: Gmail/Graph or forwarding inbox)
```

## 7. Estimated monthly cost for a 10-family pilot

Rough, to be measured: Supabase Pro ~$25, Fly.io API + worker ~$15-30, Vercel hobby/pro $0-20, Expo EAS free tier at first, Sentry free tier, Claude usage depends on session volume (track `ai_usage` from day one and set the per-family budget in `families.ai_monthly_budget_usd`).

## 8. Decisions needed

1. Agree on the 3 changes above (or keep Edge Functions / Next.js for students).
2. One monorepo (recommended) vs separate FE and BE repos. One repo keeps the contracts package and specs in a single PR; CODEOWNERS gives each developer ownership of their area.
3. Who owns which area. Suggested: Developer A = `apps/app` + `apps/admin`; Developer B = `apps/api` + `packages/ai` + `packages/engine` + `supabase/`. `packages/contracts` and `specs/` need both.
