# M12 Admin panel: frontend design

Related: `spec.md` (M12-R01..R15), `mockup.html`, `packages/contracts/src/admin` (JoseDanielRojas/tutoria#18), `docs/01-stack-recommendation.md` (Next.js App Router + shadcn/ui for the admin).

## API (link to contracts)

| Screen | Call | Schema |
|---|---|---|
| Families | `GET /v1/admin/families?limit&cursor` (+ `q`, `status` requested) | `AdminPageQuery` → `AdminFamilyList` |
| Family detail | `GET /v1/admin/families/:id` (audit logged by the API) | `AdminFamilyDetail` |
| Email reveal | requested: `POST /v1/admin/families/:id/guardians/:guardianId/email` | new |
| Usage | `GET /v1/admin/usage?from&to&familyId` | `AdminUsageQuery` → `AdminUsage` |
| Budgets | `GET /v1/admin/budgets`, `PUT /v1/admin/budgets/:familyId` | `AdminBudgetList`, `UpdateBudgetRequest` → `AdminBudget` |
| Safety queue | `GET /v1/admin/safety-alerts?status&severity&limit&cursor` | `AdminSafetyAlertQuery` → `AdminSafetyAlertList` |
| Safety excerpt | `GET /v1/admin/safety-alerts/:id` (audit logged) | `AdminSafetyAlertDetail` |
| Mark reviewed | `PATCH /v1/admin/safety-alerts/:id` | `UpdateSafetyAlertRequest` → `AdminSafetyAlert` |
| Curriculum | `GET /v1/admin/curriculum?countryCode&subjectId&grade`, `POST /v1/admin/curriculum/topics`, `PATCH`/`DELETE /v1/admin/curriculum/topics/:id` | `AdminCurriculumQuery`, `TemplateTopicList`, `CreateTemplateTopicRequest`, `UpdateTemplateTopicRequest` |
| Subjects filter | requested: global subjects list | new |

- The panel calls `apps/api` only (FE-X-02 applies to `apps/admin` too). Supabase is used only for Auth (password + MFA TOTP: `mfa.enroll`, `mfa.challenge`, `mfa.verify`, `getAuthenticatorAssuranceLevel`).
- One typed client (`src/api/client.ts`) validates every response with the contract schema; server state with TanStack Query.
- **Excerpt query** (`['admin','safety-alert',id]`): `enabled: false`, fetched only by the «Ver» click, `gcTime: 0`, removed from the cache when the panel closes. Never prefetched or retried on focus.
- **Email reveal**: a mutation, result held in component state only.

## Data

No tables or migrations from this feature. Audit rows are written by the API (DB-33). Nothing is stored in `localStorage` except the Supabase session.

## Engine / AI

None. Model ids are shown as the role names the API returns (`tutor`, `extract`, …); no model names are hard-coded in the panel.

## UI

**App:** `apps/admin`, Next.js (App Router), TypeScript strict, Tailwind + shadcn/ui primitives restyled to the tokens below, `next/font/google` for Geist and Geist Mono (no extra package). Client components for the data screens; route group `(panel)` behind an auth gate.

```
apps/admin/
  app/
    sign-in/page.tsx            password → code (enroll on first sign-in)
    (panel)/layout.tsx          AdminShell + gate (role admin, aal2, idle timeout)
    (panel)/families/page.tsx   list
    (panel)/families/[id]/page.tsx
    (panel)/usage/page.tsx
    (panel)/budgets/page.tsx
    (panel)/safety/page.tsx
    (panel)/curriculum/page.tsx
  src/
    api/          client, queries, mutations, mocks/ (validated by contract schemas)
    components/   AdminShell, FrankieMark, StatRow, DataTable, StatusDot, Meter, BarChart, HBar, AuditBanner, MaskedEmail, HiddenExcerpt, PillarList, ConfirmDialog
    lib/          budgetState, projectMonth, shortId, maskEmail, alertTrail, formatUsd, logger (scrubbing)
```

**Tokens** (CSS variables in `app/globals.css`, mapped in `tailwind.config`):

| Token | Value | Use |
|---|---|---|
| `ground` | `#05051d` | page and panels |
| `hair` / `hair-2` | `rgba(124,124,200,.14)` / `.24` | 1 px borders, table rules, inputs |
| `text` / `text-2` / `text-3` | `#f6f7fc` / `#b9c1d9` / `#8a93b2` | text levels |
| `accent` / `accent-2` | `#6254e8` / `#8b80ff` | active nav, primary buttons, selection, chart bars |
| `mint` | `#38d9b5` | good states, eyebrow labels, «2FA activo» |
| `warn` | `#ff8a5c` | near the limit, audit banner |
| `bad` | `#ff5c7a` | out of budget, high severity, delete |

Type: Geist 300 for page titles and stat values (tight tracking), 400-500 for UI; Geist Mono 10.5-12 px uppercase with wide tracking for labels, ids, dates and numbers (`tabular-nums`). Radii 8-14 px. No shadows; one faint violet radial glow at the top right of the panel. Contrast: `text-3` on `ground` passes AA for the small labels' size (check in task 1).

**Components (behavior):**
- `FrankieMark`: the «F» isotype from `apps/app/assets/images/favicon.svg` (X01-R01) as an inline SVG component; also the favicon of the panel.
- `StatusDot`: a 6 px dot + word, never color alone.
- `Meter`: 84 × 3 px; `budgetState(spent, budget)` → `ok` (< 80 %), `warning` (≥ 80 %), `exceeded` (≥ 100 %), matching `BudgetLevel`.
- `MaskedEmail`: shows the masked value; «Mostrar» runs the reveal mutation once; until the endpoint exists, it masks client side and «Mostrar» is hidden.
- `HiddenExcerpt`: dashed box «Frase del estudiante oculta» + «Ver · queda registrado»; on click, fetch and show the text with the timestamp of the reveal; cleared on unmount.
- `PillarList`: ordered list with drag handles (`@dnd-kit` is **not** added; use native drag events plus «Subir» / «Bajar» buttons for keyboard), «+ pilar», «quitar», count «4 de 6».
- `BarChart` / `HBar`: plain divs with heights or widths from the data, labels in Geist Mono; no chart library.
- `projectMonth(totalUsd, daysElapsed, daysInMonth)` = `totalUsd / daysElapsed × daysInMonth`, shown only for the Mes preset and the current month.
- Short ids: `shortId(uuid)` = first 6 + `·` + last 4 characters, full id in a tooltip and copied with a click (ids are not personal data).

**States:** skeleton rows in tables, empty sentences («No hay alertas abiertas»), error sentence + «Reintentar», 401/403 → sign-in, idle 30 min → sign-out with a sentence on the sign-in page.

## Risks and alternatives

- **Dark panel vs earlier light option:** chosen by the product owner after seeing both (2026-12-15).
- **Second factor enforced only in the UI** would be bypassable: the API must check `aal2` (requested). Until then the panel still requires the code.
- **The list carries names the UI hides:** acceptable short term; requested removal.
- **Native drag and drop** is weaker than a library; keyboard buttons keep it usable. Adding `@dnd-kit` would need approval.
- **Contract still in review (#18):** screens are built against mocks validated by the same schemas.
