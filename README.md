# TutorIA

Tutor + IA. AI tutor for students from primary to advanced levels: turns photos of books and notebooks into lessons, quizzes and a study plan aligned with the school calendar.

> This folder is the **foundation draft** of the monorepo: decisions, specs, database and team rules. Application code is scaffolded after the stack is agreed.

## Read in this order

1. `docs/01-stack-recommendation.md`: stack and architecture (decisions pending)
2. `docs/02-scope-review.md`: suggested improvements to the scope document
3. `CLAUDE.md`: shared rules for both developers' Claude Code
4. `specs/README.md`: spec-driven workflow and requirement IDs
5. `specs/database.md` + `supabase/migrations/20261201000000_init.sql`
6. `specs/backend.md`, `specs/frontend.md`

## Monorepo layout (target)

```
tutoria/
├── apps/
│   ├── app/                 Expo universal app (iOS, Android, Web): student + guardian
│   ├── admin/               Next.js admin panel (platform admins)
│   └── api/                 Hono API (src/server.ts) + pg-boss worker (src/worker.ts)
├── packages/
│   ├── contracts/           Zod schemas: endpoints, SSE TutorEvent, UiComponent, errors (FE ⇄ BE)
│   ├── engine/              pillar state machine, mastery, planner, FSRS (pure TS)
│   ├── ai/                  Claude + Voyage clients, prompts/, tools, models.ts, evals/
│   ├── db/                  Kysely client, generated types, withUserContext()
│   ├── calendar/            CalendarProvider + manual/ical/csv adapters
│   ├── i18n/                es-CR / en strings
│   └── config/              tsconfig, eslint, prettier presets
├── supabase/
│   ├── migrations/          SQL source of truth (schema + RLS)
│   ├── tests/               RLS isolation tests
│   ├── seed.sql
│   └── config.toml
├── specs/                   system specs + features/M01..M12
├── docs/                    scope (ALCANCE.pdf), decisions, adr/
├── .github/                 CODEOWNERS, PR template, workflows/
├── CLAUDE.md
├── package.json             pnpm workspaces + turbo scripts
├── pnpm-workspace.yaml
└── turbo.json
```

Dependency rule: `apps/*` → `packages/*`; `packages/engine` and `packages/contracts` depend on nothing internal; `packages/ai` → `contracts`, `engine`; `packages/db` → nothing internal. The app (`apps/app`) imports only `contracts` and `i18n`.

## Local setup

Requirements: Node 22 (`.nvmrc`), pnpm 10 (`corepack enable`), Docker (for the local Supabase stack, Postgres 17).

```
pnpm i                      install
pnpm db:start               supabase start: Postgres 17, Auth, Storage (applies supabase/migrations)
cp apps/api/.env.example apps/api/.env
pnpm dev                    api (http://localhost:3000/healthz) + worker
pnpm lint | typecheck | test
pnpm db:reset               re-apply migrations + seed
pnpm db:test                RLS isolation test (supabase/tests/rls_isolation.sql)
pnpm db:types               regenerate packages/db/src/generated/types.ts after a migration
TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
```

`pnpm db:test` and `pnpm db:types` use `DATABASE_URL`, defaulting to the local stack (`127.0.0.1:54322`). CI (`.github/workflows/ci.yml`) runs lint, typecheck, test and, on a Supabase Postgres 17 stack, the migrations, the RLS test and the `packages/db` integration tests.

## Who owns what

| Developer A (frontend) | Developer B (backend + AI) | Both |
|---|---|---|
| `apps/app`, `apps/admin`, `specs/frontend.md` | `apps/api`, `packages/{ai,engine,db,calendar}`, `supabase/`, `specs/backend.md`, `specs/database.md` | `packages/contracts`, `CLAUDE.md`, `specs/README.md` |

## Phase 1 build order (proposal)

1. Scaffold monorepo, CI, local Supabase, migration + RLS tests (B) · design system + navigation shell (A)
2. Contracts for M1 + auth/onboarding/students/devices (B) · onboarding + student mode screens (A)
3. M3/M4 ingestion pipeline (B) · camera, upload, confirm classification (A)
4. M5 engine + tutor stream + evals (B) · session screen + answer controls (A)
5. M6 assessments + graders, M7 mastery (B) · assessment screens, progress (A)
6. M2 calendar, M8 planner, M10 notifications (B) · calendar, plan, notifications UI (A)
7. M11 dashboard data, M12 admin endpoints, privacy export/delete (B) · dashboard, admin panel (A)
8. Pilot hardening: eval gate, load test, legal review items
