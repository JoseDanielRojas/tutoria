# TutorIA: instructions for Claude Code (shared by the whole team)

TutorIA is an AI tutor for students from primary to advanced levels (initial market: Costa Rica, UI in Spanish). Families upload photos of books and notebooks; TutorIA turns them into lessons, quizzes and a study plan aligned with the school calendar. Product scope: `docs/ALCANCE.pdf`. Decisions: `docs/01-stack-recommendation.md`.

**This file is shared. Do not change it in a feature PR; propose changes in their own PR reviewed by both developers.**

## How we work: spec-driven development

1. **Specs are the source of truth.** Before writing code, read the relevant spec:
   - `specs/backend.md` (API, jobs, tutor engine) · `specs/frontend.md` (app, screens) · `specs/database.md` (schema, RLS)
   - Feature specs: `specs/features/<id>-<slug>/{spec.md,design.md,tasks.md}`
2. **No code without a spec.** If the task is not covered by a spec, stop and draft or update the spec first (use `specs/features/_TEMPLATE.md`). Ask the human to approve it before implementing.
3. **Requirement IDs** (`BE-TUT-03`, `FE-SES-02`, `DB-05`, `M5-R4`...) must be cited in commit messages, PR descriptions and in the `describe`/`it` names of the tests that cover them.
4. **If code and spec disagree, the spec wins** unless the human says otherwise; then update the spec in the same PR.
5. Work one task from `tasks.md` at a time; tick it in the same PR.
6. Before changing `packages/contracts` (the FE/BE API contract), say so explicitly: both developers must review contract changes.

## Repository map

```
apps/app        Expo universal app (iOS, Android, Web): student + guardian
apps/admin      Next.js admin panel (platform admins only)
apps/api        Hono API (src/server.ts) and pg-boss worker (src/worker.ts)
packages/contracts  Zod schemas + types for every endpoint, SSE event, UI component. Shared FE/BE
packages/engine     Pure TS: pillar state machine, mastery, planner, FSRS. No I/O
packages/ai         Claude/Voyage clients, prompts, tool definitions, model routing, evals
packages/db         Kysely client, generated types, withUserContext()
packages/calendar   CalendarProvider interface + ical/csv/manual adapters
packages/i18n       UI strings (es first, en ready)
packages/config     Shared tsconfig, eslint, prettier
supabase/           migrations (SQL source of truth), tests, seed
specs/              specs (read first)
docs/               scope, decisions (ADRs in docs/adr/)
```

## Commands

```
pnpm i                    install
pnpm dev                  run api + worker + app (web) via turbo
pnpm dev --filter app     only the Expo app
pnpm db:start             supabase start (local Postgres, Auth, Storage)
pnpm db:reset             re-apply migrations + seed
pnpm db:types             regenerate packages/db types (kysely-codegen) after a migration
pnpm db:test              RLS isolation tests (supabase/tests)
pnpm lint | typecheck | test
pnpm evals [--subject math --level primary]   tutor eval suite (costs money: ask first)
```

## Non-negotiable rules

### Privacy and minors (scope section 10)
- **Never** log student messages, extracted text, photos, emails or names. Log ids only. Sentry: scrub request bodies.
- Every query on tenant data runs through `withUserContext(claims, fn)` so RLS applies. The service role (`withServiceRole`, `@tutoria/db/service`) bypasses RLS and is allowed only in:
  - workers and jobs (`apps/api/src/worker.ts`, `apps/api/src/jobs/**`) and admin endpoints (`apps/api/src/modules/admin/**`);
  - a module's `privileged/` folder (`apps/api/src/modules/<module>/privileged/**`), for the few request-time reads and writes RLS cannot express: server-only tables and columns (PIN hashes and lockouts, `question_keys`, grading fields, tutor turns and history, `ai_usage`, `integration_secrets`, `audit_log`), and rows for another member of the same family (guardian notifications raised by a student's activity, push tokens that move between members, safety alerts, data requests, topics a student confirms). Keep these repos small, name the reason in the `ServiceScope`, and never return server-only data to the client.
  - ESLint enforces this list. A new `privileged/` folder, or a new `ServiceScope` actor, must be called out in the PR description so both developers review it.
  - Every service-role query filters by `scope.familyId`. `familyId: null` is only for: cross-family maintenance jobs; admin queries across families; request limits with no family; and resolving a credential before the family is known (filter by the exact id or token hash and return only what is needed to identify the caller). Admin reads of family data must write `audit_log`.
- Each new table: has `family_id`, RLS enabled + forced, policies added (or none, for a service-only table), a case in `supabase/tests/rls_isolation.sql`, and `on delete cascade` so a family/student deletion is real. A table that holds no family data (global catalogs, hashed rate-limit windows) has no `family_id`; say why in the migration header.
- Secrets (OAuth tokens, private iCal URLs) only in `integration_secrets`, encrypted with `TOKEN_ENCRYPTION_KEY`.
- Do not collect national ID, address, or face photos. Student name = first name or nickname.
- Photos live in private buckets; the app gets signed URLs valid ≤ 10 minutes.

### Tutor and AI
- Apps never call Claude, Voyage or third parties directly. All AI goes through `packages/ai`, which records `ai_usage` and enforces the family budget.
- **The correct answer never leaves the server before the student answers.** Answer keys live in `question_keys`. Contract types for questions sent to the client must not have answer fields (there is a test for this).
- The pillar flow is decided by `packages/engine` (deterministic). Prompts produce wording and questions, not state transitions.
- Arithmetic/algebra is checked with mathjs, never by the model alone.
- Every prompt change ships with eval cases in `packages/ai/evals/` and a passing `pnpm evals` run for the affected subject/level, linked in the PR.
- Model IDs live only in `packages/ai/src/models.ts`. Do not hard-code model names anywhere else.

### Code style
- TypeScript strict, ESM, no `any` (use `unknown` + Zod). Named exports.
- Identifiers, code comments, commits and specs in **English**. User-facing text in **Spanish** via `packages/i18n` (never hard-code UI strings).
- Validate every external input with Zod from `packages/contracts`. API handlers are thin: parse, call a service, map errors.
- Errors: typed `AppError(code, httpStatus)`; codes are listed in `packages/contracts/src/errors.ts`.
- Dates: store `timestamptz` in UTC; convert with the family timezone (`families.timezone`) at the edges. Use `date-fns-tz`.
- DB: SQL migrations only via `supabase migration new <name>`; never edit an applied migration. Regenerate types after.
- Tests: Vitest next to the code (`*.test.ts`). Engine and grading must have unit tests; new endpoints need an integration test.
- Small PRs (< 400 lines changed when possible), one feature task each.

## Git
- Branches: `feat/<req-id>-<slug>`, `fix/<slug>`, `spec/<slug>`.
- Conventional commits: `feat(api): BE-TUT-03 persist engine state per turn`.
- `main` is protected: PR + 1 review from the other developer + green CI.
- Spec PRs (`spec/...`) are merged before the implementation PRs that depend on them.

## When unsure
Ask the human instead of guessing on: pedagogy rules, privacy, anything that touches money (AI budget), data deletion, or a contract change.
