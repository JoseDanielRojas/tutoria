# M12 Admin panel: frontend

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José, who also approves per specs/README.md)
Scope refs: ALCANCE M12 (panel de administración), §10 (privacy: admin access to a family is logged) · System spec refs: FE-ADM-01..05, BE-ADM-01..06, BE-AI-04, DB-20, DB-33
Backend contract: JoseDanielRojas/tutoria#18 (`packages/contracts/src/admin`, `apps/api/src/modules/admin`)
Design refs: `specs/features/M12-admin/mockup.html`, `specs/features/X01-frankie-brand/` (colors, isotype)

> **Slice:** `apps/admin`, the Next.js panel for platform admins only: sign-in with a second factor, families, one family's detail, AI usage and budgets, the safety alerts queue, and the reference curriculum editor. Desktop only.

---

## Problem and goal

The two of us (and later a small support team) need to run the platform: see which families are active and how much AI each one spends, raise or lower a family's budget, watch safety alerts across families, and keep the reference curriculum that helps Frankie place what families upload. Every look at a family's data must be on purpose and logged.

**Success:** an admin answers "who is spending the most this month and why" in under a minute; sees an open safety alert and marks it reviewed; edits a topic's pillars; and never sees a child's words or a guardian's email unless they ask for it, with that request logged.

## Users and scenarios

1. **Budget check.** The admin opens Familias, sees one family at «Sin presupuesto», opens it (the audit banner shows), and raises its budget from $10 to $15.
2. **Spend.** Uso de IA, «Mes»: $142.80, most of it in Clases; the projection says the month ends near $316.
3. **Safety.** Alertas shows one «Alta · Malestar», «Encargado avisado». The admin opens it, chooses «Ver · queda registrado» only if needed, then «Marcar revisada».
4. **Curriculum.** Currículo, CR · Matemáticas · 4.º: adds «Fracciones» with four pillars in order and its MEP reference.

## Requirements

| ID | Requirement (EARS) | Priority |
|---|---|---|
| M12-R01 | **Sign-in** (FE-ADM-01): email and password with the Supabase Auth SDK, then a 6-digit code from an authenticator app (Supabase MFA, TOTP). First sign-in enrolls the factor (QR code + code). A user whose `profiles.role` is not `admin` sees «Esta cuenta no tiene acceso al panel» and is signed out. Every route outside sign-in requires an admin session at the second factor (see *Dependencies*). | Must |
| M12-R02 | **Shell:** left navigation with the Frankie «F» isotype and «FRANKIE / ADMIN», numbered items (01 Familias, 02 Uso de IA, 03 Presupuestos, 04 Alertas with the count of open alerts, 05 Currículo), the signed-in admin, «2FA activo», and «Cerrar sesión». Breadcrumbs in Geist Mono. | Must |
| M12-R03 | **Families list** (FE-ADM-02, `GET /v1/admin/families`): columns Id (short form), Plan, Encargados, Estudiantes, Gasto / presupuesto (amounts + a thin meter colored by level), Creada, Estado (Activa, Cerca del límite ≥ 80 %, Sin presupuesto ≥ 100 %, Cerrada · <fecha de cierre>). **No family names in the list**, even though the API returns `name` (see *Dependencies*). Paged with «Siguiente». Search by id and a filter Activas / Cerradas / Todas (see *Dependencies*). | Must |
| M12-R04 | **Families summary row:** students, month spend, families near the limit, families out of budget. Shown only when the backend provides it (see *Dependencies*); hidden otherwise. | Should |
| M12-R05 | **Family detail** (FE-ADM-02, `GET /v1/admin/families/:id`): a fixed banner «Esta lectura quedó registrada: quién, cuándo y qué familia.»; family id, plan, country, timezone, creation date; month spend vs budget; guardians (name, **email masked** as `a•••@gmail.com`, owner flag); students (name or nickname, grade, level); privacy requests (kind, student, status, dates). No conversations, materials or progress. «Editar presupuesto» opens the budget editor (R08). | Must |
| M12-R06 | **Reveal a guardian's email:** «Mostrar» next to a masked email shows it in full only after an explicit click, and the reveal is logged by the backend (see *Dependencies*). The email is not copied to the clipboard automatically and disappears when leaving the page. | Must |
| M12-R07 | **AI usage** (FE-ADM-03, `GET /v1/admin/usage`): range presets 7 d / Mes / 90 d (UTC dates, ≤ 366 days) and an optional family filter; totals (spend, calls, spend per active family, projection for the month when the preset is Mes); spend per day (bars); spend per feature (thin bars); per model role (calls, input and output tokens, USD); top families by spend (ids only, linking to their detail). Amounts in USD with 2 decimals. | Must |
| M12-R08 | **Budgets** (FE-ADM-03, BE-ADM-06): `GET /v1/admin/budgets` table for the current UTC month, highest spend ratio first (family id, budget, spent, level); edit a budget inline or from the family detail with `PUT /v1/admin/budgets/:familyId` (0-10 000, cents), confirming the new value before saving. | Must |
| M12-R09 | **Safety queue** (FE-ADM-04, `GET /v1/admin/safety-alerts`): filters Abiertas / Revisadas / Todas and severity; rows with severity (dot + word), category, family id, status (Abierta, Encargado avisado, Revisada), created time; newest high severity first. Selecting a row shows the detail panel from the row data (student id, session id, trail: created, guardian notified, reviewed). | Must |
| M12-R10 | **The student's words stay hidden:** the panel shows «Frase del estudiante oculta» and a button «Ver · queda registrado». Only that click calls `GET /v1/admin/safety-alerts/:id` (which returns the excerpt and is logged). The excerpt is kept in memory only while the panel is open, never cached, logged or prefetched. | Must |
| M12-R11 | **Mark reviewed:** «Marcar revisada» calls `PATCH /v1/admin/safety-alerts/:id {status: 'reviewed'}` and updates the row and the open count. The admin only monitors: contacting the family is the guardian's alert flow (M11); no internal notes in phase 1. | Must |
| M12-R12 | **Curriculum editor** (FE-ADM-05, `GET/POST/PATCH/DELETE /v1/admin/curriculum…`): filters country, subject and grade; ordered topic list with pillar counts; «+ Tema»; editing a topic's title, official reference and **pillars in order** (add, remove, reorder by drag and by keyboard); «Guardar» sends the whole pillar list; «Borrar tema» asks for confirmation. A topic needs **3 to 6 pillars** to save (FE-MAT-02, BE-ING-05; see *Dependencies*). Unsaved changes warn before leaving. | Must |
| M12-R13 | **Look** (decision 2026-12-15): dark and technical, in Frankie's colors: space blue ground `#05051d`, 1 px hairlines, violet `#6254e8` for active items and primary actions, mint `#38d9b5` for good states, orange `#ff8a5c` and red only for status; Geist (light weights, large numbers) and Geist Mono (ids, dates, figures, small uppercase labels); no shadows, no colored cards, no decorative icons. | Must |
| M12-R14 | **States:** every screen has loading (skeleton rows), empty, error (sentence + «Reintentar») states; a 401/403 sends the admin to sign-in; a session idle for 30 minutes signs out. Desktop only: designed for ≥ 1280 px, usable from 1024 px; narrower windows show «Use una pantalla más grande». | Must |
| M12-R15 | **Privacy:** the panel never logs or sends to Sentry family or student names, emails, excerpts or request bodies; logs carry ids only. No export, CSV or bulk copy of personal data from any screen. Strings come from `packages/i18n` (`admin.*`). | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| M12-AC01 | Given a signed-in user whose role is not admin, when any panel route loads, then the user is signed out with «Esta cuenta no tiene acceso al panel». | component (mock auth) |
| M12-AC02 | Given an admin with password but no second factor, when a panel route loads, then the code step is shown and no admin request is sent. | component |
| M12-AC03 | Given a families page whose items include `name`, then no family name is rendered in the list. | component |
| M12-AC04 | Given a family at $9.20 of $10, then the row reads «Cerca del límite» with the warning meter; at $10 of $10, «Sin presupuesto». | unit (`budgetState`) |
| M12-AC05 | Given a family detail, then the audit banner is visible and every guardian email is masked; when «Mostrar» is clicked, then the reveal request is sent once and the full email is shown. | component |
| M12-AC06 | Given an alert selected in the queue, then no detail request has been sent; when «Ver · queda registrado» is clicked, then exactly one `GET /v1/admin/safety-alerts/:id` is sent and the excerpt is shown; when the panel closes, then the excerpt is gone from memory and the query cache. | component |
| M12-AC07 | Given an open alert, when «Marcar revisada» succeeds, then the row reads «Revisada» and the open count drops by one. | component |
| M12-AC08 | Given a topic with 2 pillars, then «Guardar» is disabled with «Agregue al menos 3 pilares»; given 7, «Máximo 6 pilares»; given 4 reordered, then the PATCH carries them in the new order. | component |
| M12-AC09 | Given usage for 1-14 December with $142.80, when the preset is Mes, then the projection is $142.80 / 14 × 31 = $316.20. | unit (`projectMonth`) |
| M12-AC10 | Given any M12 screen, then no log or Sentry event contains names, emails or excerpts. | unit (logger scrubbing) |

## Out of scope

- Editing family or student data, signing in as a family, resetting passwords (support tools): later.
- Internal notes or assignment on safety alerts (decision: the admin only monitors and marks reviewed).
- Exporting any list to CSV or files.
- Managing admin accounts and roles from the panel (done in Supabase for now).
- Billing, plans and payments.
- Mobile layout.

## Dependencies (Developer B)

Delivered in JoseDanielRojas/tutoria#18 (not merged yet): families list and detail, usage, safety queue with detail and review, curriculum topics CRUD, budgets list and update.

Requested (contract change, reviewed by both developers):
- [ ] **Second factor required on `/v1/admin/*`:** the API refuses admin requests whose token is not at `aal2` (Supabase MFA), with a code the panel can map to the code step.
- [ ] **Family names out of the list:** drop `name` from `AdminFamilySummary` (keep it in the detail), so the list does not carry names it never shows.
- [ ] **Masked emails and a logged reveal:** the detail returns guardians' emails masked; a new endpoint (e.g. `POST /v1/admin/families/:id/guardians/:guardianId/email`) returns one full email and writes `audit_log`.
- [ ] **Families search and filter:** `GET /v1/admin/families?q=<id prefix>&status=active|closed|all`.
- [ ] Optional: **summary numbers** for the list (`students`, `studentsNew7d`, `budgetWarning`, `budgetExceeded`), e.g. `GET /v1/admin/overview`.
- [ ] **Subjects for the curriculum filter:** a global subjects list for admins (e.g. `GET /v1/admin/subjects`); today only `GET /v1/students/:id/subjects` exists.
- [ ] **Pillars 3 to 6:** `CreateTemplateTopicRequest` / `UpdateTemplateTopicRequest` accept 0-30 objectives; align with the 3-6 rule of FE-MAT-02 and BE-ING-05, or confirm that template topics may differ.

## Decisions

- **Dark, technical, Frankie colors and isotype** for the panel (product decision, 2026-12-15; replaces the earlier light option). Geist is used only in `apps/admin`; the family app keeps Plus Jakarta Sans.
- **No names in lists, masked emails, hidden excerpts**, each revealed only on a logged click (Developer A's proposals; not objected).
- **Money in dollars only in this panel**; families see percentages (M10).
- **The admin only monitors safety alerts and marks them reviewed** (Developer A's proposal; not objected).

## Open questions

- Who besides the two developers will be admin in the pilot? It decides whether roles (read-only support) are needed soon.
- Copy of every screen is a draft: for Jose.
