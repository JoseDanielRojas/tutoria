# Backend spec

Status: Draft for review · Owner: Developer B · Covers Phase 1 (MVP) modules M1-M8, M10-M12 and Phase 2 hooks.
Related: `specs/database.md`, `specs/frontend.md`, contracts in `packages/contracts`.

## 1. Components

| Component | Path | Runs as |
|---|---|---|
| HTTP API (REST + SSE) | `apps/api/src/server.ts` | Fly.io app `tutoria-api`, ≥ 2 machines |
| Worker (pg-boss jobs + cron) | `apps/api/src/worker.ts` | Fly.io app `tutoria-worker`, 1+ machines |
| Tutor/mastery/planner logic | `packages/engine` | library, pure functions, no I/O |
| AI layer | `packages/ai` | library: Claude + Voyage clients, prompts, tools, usage metering, evals |
| DB access | `packages/db` | Kysely + `withUserContext` |
| Calendar adapters | `packages/calendar` | library |
| Contracts | `packages/contracts` | Zod schemas shared with FE |

`apps/api/src` layout: `modules/<module>/{routes.ts, service.ts, repo.ts, *.test.ts}`, `jobs/<queue>.ts`, `lib/{auth,errors,logger,storage,push,email}.ts`.

## 2. Cross-cutting requirements

| ID | Requirement |
|---|---|
| BE-X-01 | All endpoints are under `/v1`, JSON, validated with Zod schemas from `packages/contracts`. OpenAPI 3.1 is generated at `/v1/openapi.json` (dev only, not when `NODE_ENV=production`) from the contracts with Zod's `z.toJSONSchema` and the route catalogue `apps/api/src/openapi/registry.ts` (a test fails if it differs from the mounted routes). |
| BE-X-02 | Auth header `Authorization: Bearer <token>`. Accepted tokens: Supabase guardian JWT (verified with Supabase JWKS) or TutorIA student token (EdDSA, `iss=tutoria-api`, 15 min). |
| BE-X-03 | After auth, the API resolves claims `{sub, app_role, family_id, student_id?}` and runs every DB call in `withUserContext(claims, tx => ...)` (sets `role authenticated` + `request.jwt.claims` locally). |
| BE-X-04 | Errors: `{ error: { code, message, details? } }`. Codes in `packages/contracts/src/errors.ts` (e.g. `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION`, `CONSENT_REQUIRED`, `AI_BUDGET_EXCEEDED`, `AI_UNAVAILABLE`, `RATE_LIMITED`, `PIN_LOCKED`, `PIN_INCORRECT`, `DEVICE_REVOKED`, `RECENT_AUTH_REQUIRED`). `UNAUTHORIZED` (401) is only for a missing, invalid or expired session or credential: the app refreshes or signs out on it. `PIN_INCORRECT` (422) is a wrong PIN in any PIN check (BE-AUTH-05, BE-AUTH-09 `currentPin`, BE-AUTH-10) and carries `details.attemptsRemaining` (`PinIncorrectDetails`); the session stays valid. `PIN_LOCKED` (429) carries `details.retryAfterSeconds` (`PinLockedDetails`). `RATE_LIMITED` (429) carries `details.retryAfterSeconds` (`RateLimitedDetails`) and a `Retry-After` header. `DEVICE_REVOKED` (401) means "this device is not linked": unknown `deviceId`, wrong device secret, revoked device, or a student refresh/access token of a revoked device; the app clears the device secret and shows the unlinked screen (M01-R14). |
| BE-X-05 | Endpoints that touch a student's data require the needed consents (`minor_profile`, `ai_processing`) or return `CONSENT_REQUIRED`. |
| BE-X-06 | Logs are structured (pino), contain ids only, never content (CLAUDE.md privacy rules). Sentry with body scrubbing. |
| BE-X-07 | Rate limits per user: 60 req/min general, 20 tutor turns/min, 30 uploads/hour. Unauthenticated requests are limited per client IP: `Fly-Client-IP`, or the first `X-Forwarded-For` entry only when `TRUST_X_FORWARDED_FOR=true` (a proxy that overwrites the header), else one shared `unknown` bucket. Windows live in Postgres (`api_rate_limits`, DB-23) so the limit holds across API machines and restarts. |
| BE-X-08 | Mutating endpoints accept `Idempotency-Key`; tutor turns use `clientTurnId`. Keys are per caller and stored in Postgres (`api_idempotency_keys`, DB-23), shared by every API machine: a completed response is replayed for 24 h; a key whose first request is still running (reserved up to 5 min) answers `CONFLICT`. |
| BE-X-09 | Times are ISO-8601 UTC in the API. Day-based logic (plans, quiet hours) uses `families.timezone`. |
| BE-X-10 | Health: `GET /healthz` (liveness), `GET /readyz` (DB + queue). |
| BE-X-11 | CORS for browser clients (Expo web): only origins listed in `CORS_ALLOWED_ORIGINS` (comma-separated `scheme://host[:port]`, validated at startup) get `Access-Control-Allow-Origin` (echoed, never `*`); unset or empty = no CORS headers and no preflight answers (the production default unless the web app runs on another origin). Allowed request headers: `Authorization`, `Content-Type`, `Accept`, `Idempotency-Key`, `X-Device-Id`; methods `GET, POST, PUT, PATCH, DELETE`; exposed: `Retry-After`, `X-Request-Id`, `Idempotent-Replayed` (the app logs turn replays); no credentials (bearer auth, no cookies). Applied before every route, so error and SSE responses carry the headers. Local dev value: `http://localhost:8081`. |

## 3. Auth and accounts (M1)

| ID | Requirement |
|---|---|
| BE-AUTH-01 | Guardian signs up with Supabase Auth (email+password, magic link, Google, Apple). Then `POST /v1/onboarding {familyName, timezone, consents[]}` creates `families` + owner `profiles` row and records `terms` + `privacy_policy` consents in one transaction. Missing or ungranted required consent → `VALIDATION`. A second call for a user who already has a profile → `CONFLICT`. |
| BE-AUTH-02 | `POST /v1/students` creates a student; the body carries `consents[]` for that student. `minor_profile` granted is required (else `CONSENT_REQUIRED`); `ai_processing` is recorded when present. Consent rows and the student are written in one transaction. `avatar` must be an id from `AVATAR_IDS` in contracts (else `VALIDATION`). An optional `pin` (4-6 digits) is hashed (argon2id) and stored in the same transaction, so the add-student form is one atomic request; without it the student has no PIN until BE-AUTH-03. School (M01-R05): `schoolId` (catalog, BE-AUTH-13) or `schoolName` (free text, 1-120 chars, DB-17), never both non-null in one request (`VALIDATION`). On create and `PATCH`, setting one clears the other. Interests (M01-R05): `interests` is 1-3 distinct ids from `INTEREST_IDS` in contracts (required on create; same rule on `PATCH` when sent, else `VALIDATION`); `interestOther` is optional free text, 1-40 chars trimmed (`null` on `PATCH` clears it), stored in `students.interest_other` (DB-18), used only as prompt wording, never logged. Labels come from `packages/i18n` (`interests.<id>.label` / `.chip`). |
| BE-AUTH-03 | `PUT /v1/students/:id/pin` sets a 4-6 digit PIN (argon2id) and clears that student's lockouts. |
| BE-AUTH-04 | `POST /v1/devices {name, platform}` (guardian) pairs the current device for student mode; returns `deviceId` + device secret (stored hashed in `devices.refresh_token_hash`). Requires the guardian PIN to be set (else `CONFLICT` with `details.reason = 'guardian_pin_missing'`). `GET /v1/devices` returns `id, name, platform, createdAt, lastSeenAt, revokedAt`. |
| BE-AUTH-05 | `POST /v1/student-sessions {deviceId, deviceSecret, studentId, pin}` returns student access token (15 min) + refresh token. Wrong PIN → `PIN_INCORRECT` (422, `details.attemptsRemaining`). 5 wrong PINs → lockout per student+device, stored in `pin_attempts`; consecutive lockouts escalate: 15 min, then 1 h, then 24 h each (a correct PIN, a PIN reset, or a day with no lockout and no wrong PIN starts again at 15 min); the 5th wrong PIN and every try while locked → `PIN_LOCKED` with `retryAfterSeconds`. The response never reveals whether the PIN length was right. Unknown device, wrong device secret or revoked device → `DEVICE_REVOKED` (one answer for all three). |
| BE-AUTH-06 | `POST /v1/student-sessions/refresh` rotates the refresh token; revoked device → `DEVICE_REVOKED`. `DELETE /v1/devices/:id` revokes the device and all student tokens on it, and deletes its `pin_attempts`. |
| BE-AUTH-07 | `GET /v1/me` returns the caller: guardian `{kind:'guardian', profile, family, students[], pendingConsents[], setup}` or student `{kind:'student', student, family, pendingConsents[]}`. A signed-in Supabase user with no profile yet returns `{kind:'guardian', profile:null, family:null, students:[], pendingConsents:[], setup:null}` (200, not 404) so the app can resume onboarding (M01-R03). |
| BE-AUTH-08 | Consents: `GET /v1/consents`, `POST /v1/consents {type, studentId?, version, granted}`. Current document versions served by `GET /v1/legal/versions`. |
| BE-AUTH-09 | `PUT /v1/me/pin {pin}` sets or changes the guardian PIN (4-6 digits, argon2id in `profiles.pin_hash`). Setting it the first time needs only the guardian session. Changing an existing PIN needs either `currentPin` in the body or a recent sign-in (Supabase JWT `iat` ≤ 5 min ago, else `RECENT_AUTH_REQUIRED`), which is the "Olvidé mi PIN" path (M01-R13). A wrong `currentPin` → `PIN_INCORRECT` (422, `details.attemptsRemaining`); 5 per 15 min per guardian, then `PIN_LOCKED`. Clears the guardian's lockouts. |
| BE-AUTH-10 | `POST /v1/me/pin/verify {pin}` (guardian session, `X-Device-Id` header of the paired device) returns `{ok:true}` or `PIN_INCORRECT` (422, `details.attemptsRemaining`; never `UNAUTHORIZED`, so a typo does not look like a lost session). 5 wrong attempts → lockout per profile+device in `pin_attempts`, escalating like BE-AUTH-05 (15 min, 1 h, 24 h; `PIN_LOCKED` with `retryAfterSeconds`). The app then requires a full sign-in and BE-AUTH-09. |
| BE-AUTH-11 | `GET /v1/me` `setup` for guardians: `{availability, calendar, studentModeDevice, notifications}` booleans = any student has `study_availability` rows / any `calendar_connections` or `school_events` row / any non-revoked device / any push token for this profile (M01-R07). |
| BE-AUTH-12 | PINs, device secrets and tokens are never logged; lockout events log `deviceId`, subject id and counts only. |
| BE-AUTH-13 | `GET /v1/schools?q=` (guardian) searches the global `schools` catalog for the add-student form (M01-R05): `q` 2-80 chars, matched anywhere in the name, case- and accent-insensitive (`unaccent`), `%`/`_` literal; only schools with the family's `country_code`; at most 20, names starting with `q` first, then alphabetical. Response `{ schools: [{ id, name }] }`. A school not in the catalog is typed as `schoolName` (BE-AUTH-02, DB-17). |
| BE-AUTH-14 | `GET /v1/subjects` (guardian or student, under RLS) returns the global `subjects` catalog (DB-20, seeded by migration `20261204000100`) so the add-student form can offer a subject picker (M01-R05) and send `subjectIds` on `POST /v1/students` / `PATCH /v1/students/:id`. Response `{ subjects: [{ id, code, nameEs, nameEn, isLanguage }] }` (`SubjectCatalogResponse`), ordered by `nameEs`. No family data, so no consent check. |

## 4. Endpoint catalogue (Phase 1)

Role: G = guardian, S = student (self only), A = admin.

| Area | Method + path | Role | Notes |
|---|---|---|---|
| Account | `POST /v1/onboarding` | G | BE-AUTH-01 |
| | `PUT /v1/me/pin` · `POST /v1/me/pin/verify` | G | BE-AUTH-09/10, guardian PIN |
| | `GET /v1/me` · `PATCH /v1/families/me` | G,S · G | quiet hours, timezone |
| Students | `GET/POST /v1/students` · `GET/PATCH/DELETE /v1/students/:id` | G | DELETE creates `delete_student` data request |
| | `PUT /v1/students/:id/pin` · `PUT /v1/students/:id/subjects` | G | |
| | `GET /v1/schools?q=` | G | BE-AUTH-13, school catalog search |
| | `GET /v1/subjects` | G,S | BE-AUTH-14, global subject catalog |
| | `PUT /v1/students/:id/availability` | G | study slots |
| Devices | `POST /v1/devices` · `GET /v1/devices` · `DELETE /v1/devices/:id` | G | |
| | `POST /v1/student-sessions` · `POST /v1/student-sessions/refresh` | device | BE-AUTH-05/06 |
| | `POST /v1/push-tokens` · `DELETE /v1/push-tokens/:token` | G,S | |
| Consents | `GET/POST /v1/consents` · `GET /v1/legal/versions` | G | |
| Calendar | `GET /v1/students/:id/events?from&to` | G,S | merged view for the student |
| | `POST /v1/events` · `PATCH/DELETE /v1/events/:id` | G | manual; `studentIds[]`, `topicIds[]` |
| | `POST /v1/calendar-connections` · `POST /v1/calendar-connections/:id/sync` · `DELETE …/:id` | G | ical_url; requires `calendar_access` consent |
| | `POST /v1/calendar-imports` | G | upload id of `.ics` or `.csv` (template) → preview → confirm |
| | `GET/POST /v1/school-terms` | G | |
| Uploads | `POST /v1/uploads` | G,S | returns signed upload URL + `uploadId`; images ≤ 10 MB, PDF ≤ 20 MB; purpose `material`, `answer_photo` (photo of handwritten work for a `photo` input) or `calendar_import` |
| Materials | `POST /v1/materials {studentId, uploadIds[], subjectHint?}` | G,S | enqueues `material.extract` |
| | `GET /v1/materials/:id` · `GET /v1/students/:id/materials` | G,S | status + detection proposal |
| | `POST /v1/materials/:id/confirm {subjectId, topicId? , newTopic?, objectives[]}` | G,S | user corrects classification (M3-AC) |
| Curriculum | `GET /v1/students/:id/subjects` · `GET /v1/students/:id/topics?subjectId` | G,S | |
| | `GET /v1/topics/:id` · `PATCH /v1/topics/:id` · `PATCH /v1/objectives/:id` | G,S · G | |
| Tutoring | `POST /v1/sessions {studentId, topicId}` | S (G for preview) | resumes active session if any |
| | `GET /v1/sessions/:id` | G,S | full state to resume (messages, pillars, pending component) |
| | `POST /v1/sessions/:id/turns` (SSE) | S | section 6 |
| | `POST /v1/sessions/:id/end` | S | triggers summary job |
| Assessments | `POST /v1/assessments {studentId, topicId, mode, eventId?}` | S | `unprepared=true` if not all pillars understood |
| | `GET /v1/assessments/:id` | G,S | questions without keys |
| | `PUT /v1/assessments/:id/answers/:questionId` | S | practice → returns feedback; mock → ack |
| | `POST /v1/assessments/:id/submit` | S | returns results per pillar |
| Progress | `GET /v1/students/:id/progress` | G,S | coverage per subject, streak, weekly minutes |
| | `GET /v1/students/:id/mastery?subjectId` · `GET /v1/students/:id/mastery-history?objectiveId` | G,S | |
| | `GET /v1/students/:id/alerts` | G | weak topics, pillars to reinforce, upcoming exams with low mastery |
| | `GET /v1/students/:id/conversations` · `GET /v1/sessions/:id/transcript` | G | writes `audit_log` |
| Plan | `GET /v1/students/:id/plan?week=YYYY-MM-DD` | G,S | |
| | `POST /v1/students/:id/plan/generate` · `POST /v1/plans/:id/approve` | G | |
| | `PATCH /v1/study-tasks/:id` | G,S | move/skip/done |
| Notifications | `GET/PUT /v1/notification-preferences` · `GET /v1/notifications` | G,S | |
| Privacy | `POST /v1/students/:id/export` · `GET /v1/data-requests/:id` | G | export ZIP (JSON + photos), signed URL 24 h |
| | `DELETE /v1/students/:id` · `POST /v1/families/me/close` | G | real deletion (DB-35) |
| Safety | `GET /v1/safety-alerts` · `PATCH /v1/safety-alerts/:id` | G | |
| Admin | `/v1/admin/families`, `/v1/admin/usage`, `/v1/admin/safety-alerts`, `/v1/admin/curriculum`, `/v1/admin/budgets` | A | service role + `audit_log` on every family read |

## 5. Content ingestion (M3, M4)

| ID | Requirement |
|---|---|
| BE-ING-01 | Upload: the client uploads directly to Storage with a signed URL to `materials/{family_id}/{material_id}/{page}.jpg`. Client compresses to ≤ 2048 px long edge. |
| BE-ING-02 | Job `material.extract` (per material): for each page call Claude vision (`EXTRACT` model) with a strict JSON schema: `{text, legibility 0-1, language, subjectGuess, topicGuess, objectives[3..6], warnings[]}`. Handwriting supported. |
| BE-ING-03 | If any page has legibility < 0.5, set status `needs_confirmation` with warning `ILLEGIBLE_PAGE` so the app asks for a retake. |
| BE-ING-04 | The job matches the guess against the student's existing topics (same subject, similar title via embedding similarity ≥ 0.85) and proposes "add to existing topic" or "new topic". Status → `needs_confirmation`. Target: ≤ 20 s per photo (p90). |
| BE-ING-05 | On confirm, the API creates/updates `topics` + `learning_objectives` (3-6), sets `materials.status = ready` and enqueues `material.embed`. |
| BE-ING-06 | Job `material.embed`: split text into ~500-token chunks with page numbers, embed with Voyage, store in `material_chunks`, tag `objective_ids` (Haiku classification). |
| BE-ING-07 | Where a template curriculum exists for the student's country/grade/subject, the extraction prompt receives it and the proposal links `template_topic_id`/`template_objective_id`. |

## 6. Tutoring sessions (M5): protocol

### 6.1 Turn request

`POST /v1/sessions/:id/turns` with body (`TurnRequest` in contracts):

```ts
{ clientTurnId: uuid, input:
    | { kind: 'start' }                                  // first turn or resume
    | { kind: 'text', text: string, via: 'keyboard'|'dictation' }
    | { kind: 'choice', questionId, optionIds: string[], justification?: string }
    | { kind: 'fill', questionId, blanks: string[] }
    | { kind: 'order', questionId, itemIds: string[] }
    | { kind: 'match', questionId, pairs: [string, string][] }
    | { kind: 'steps', questionId, steps: string[] }      // math procedure typed
    | { kind: 'photo', questionId?, uploadId }            // handwritten work
    | { kind: 'help', action: 'didnt_understand'|'hint'|'another_example' } }
```

"Repetir en voz alta" is client-side TTS; it does not call the server.

### 6.2 SSE response events (`TutorEvent` in contracts)

| Event | Data | Notes |
|---|---|---|
| `turn.accepted` | `{turnId, seq}` | sent immediately |
| `grading.result` | `{questionId, correct, score, feedback}` | when the input answered a pending question |
| `message.delta` | `{text}` | streamed tutor text (Markdown + KaTeX `$…$`) |
| `ui.component` | `UiComponent` | see 6.3; rendered by the app, never parsed from text |
| `pillar.updated` | `{objectiveId, status, step}` | session progress zone |
| `safety.notice` | `{kind}` | when the safety protocol was triggered |
| `turn.completed` | `{turnId, sessionStatus, pendingQuestionId?}` | persisted; safe to resume |
| `error` | `{code, retryable}` | `AI_UNAVAILABLE`, `AI_BUDGET_EXCEEDED`… |

| ID | Requirement |
|---|---|
| BE-TUT-01 | First `message.delta` within 3 s p90 of the request (scope §11). |
| BE-TUT-02 | Idempotent: repeating a `clientTurnId` replays the stored result instead of calling the model again. |
| BE-TUT-03 | The session is persisted after every turn: `session_messages` (student + tutor, with `ui_components` and raw `llm_content`), `session_pillars`, `tutoring_sessions.engine_state`. A dropped connection or another device resumes with `GET /v1/sessions/:id`. |
| BE-TUT-04 | One active session per student and topic (DB unique index). Starting again resumes. |
| BE-TUT-05 | Answer keys are never included in any event or response before the student answers that question. Contract test asserts the `UiComponent` question schemas have no key fields. |

### 6.3 UI components (`UiComponent`, discriminated union)

`whiteboard {blocks: (markdown | formula | image{materialPageId, crop?} | steps[] | diagram{mermaid})[]}` ·
`question {questionId, type, stem, options?, blanks?, items?, allowPhoto, allowDictation}` ·
`pillar_progress {pillars: {objectiveId, title, status}[]}` ·
`session_summary {ideas: string[3], achievement?, nextStep}` ·
`suggest_break {reason}` ·
`assessment_ready {topicId, unprepared}`.

### 6.4 Tutor engine (packages/engine): pillar state machine

Per pillar: `diagnose → explain → verify → (fail → reexplain(approach) → verify)* → guided_practice → independent_practice → understood`.

| ID | Requirement |
|---|---|
| BE-ENG-10 | `diagnose`: one short question. If correct, skip to `verify` with a harder check (accelerate). If that accelerated check is failed (or `didnt_understand` is pressed on it), go to `explain` at normal difficulty; it does not count as a failed verification. |
| BE-ENG-11 | `verify` requires the student to explain or solve (open answer or problem), never a yes/no "¿entendiste?". |
| BE-ENG-12 | On a failed verification the engine selects the next unused approach from `[analogy, visual, smaller_steps, simpler_example]` (never repeats one in the same pillar). After `maxApproachesPerPillar` (3) failures: pillar → `needs_reinforcement`, `mastery.status = needs_reinforcement`, a review study task is scheduled, guardian notified (`notify_guardian` type `pillar_to_reinforce`), and the session moves to the next pillar. |
| BE-ENG-13 | Help buttons: `didnt_understand` = treat as failed verification (change approach, no penalty to mastery); `hint` = increase `hint_level` (max 3, graded hints, never the answer); `another_example` = new example within the current step. |
| BE-ENG-14 | `independent_practice` correct → pillar `understood`; mastery evidence recorded (source `session_check`). Wrong → back to `guided_practice`; `maxPracticeMisses` (2) independent-practice misses since the last approach change count as a failed verification (BE-ENG-12), so a pillar always ends. |
| BE-ENG-15 | When all pillars are `understood` or `needs_reinforcement`, emit `session_summary` + `assessment_ready`. |
| BE-ENG-16 | Frustration detection: ≥ 3 wrong answers in a row, or 3 consecutive student messages each shorter than the previous and < 15 characters → lower difficulty one level and offer a different activity or `suggest_break`. |
| BE-ENG-17 | Session length target from `app_settings.tutor.sessionMinutes[level]`; when exceeded, finish the current pillar and close. |
| BE-ENG-18 | The engine is a pure function `step(state, event) → {state, directive}`; 100% unit-tested for transitions. |

### 6.5 Turn pipeline (apps/api `modules/tutoring`)

1. Auth, budget check, idempotency check, persist student message.
2. If the input answers a pending question → **grade** (section 7) → emit `grading.result`.
3. `engine.step(state, event)` → new state + **directive** (current pillar, step, approach, hint level, what to produce: explanation / question type / summary).
4. Build context: cached system prompt (tutor rules, level style, safety protocol, tool definitions); student context (name, grade, level, interests, preferences, last 3 session summaries, misconceptions); retrieved material chunks for the current objective (top 4, with page numbers for citation); conversation history; the directive as a mid-conversation system message.
5. Stream Claude (`TUTOR` model). Text deltas → `message.delta`. Tool calls → handled by the API:
   - `show_whiteboard(blocks)` → `ui.component whiteboard`
   - `ask_question(type, stem, options…, answer_key, rubric, difficulty)` → stores `questions` + `question_keys`, emits sanitized `ui.component question`
   - `notify_guardian(reason, message)` → notification (rate-limited)
   - `flag_safety(category, severity, excerpt)` → safety protocol (section 10)
   - Pillar transitions and review scheduling are **not** model tools; the engine does them (scope tools `marcar_pilar`, `programar_repaso`, `revisar_respuesta` are replaced by engine logic and graders).
6. Persist tutor message + state, record `ai_usage`, emit `pillar.updated` and `turn.completed`.
7. In parallel with step 5: Haiku safety pre-screen of the student's message (section 10).

### 6.6 Tutor prompt rules (encoded in `packages/ai/prompts/tutor.system.md`, tested by evals)

Socratic; one question per message; 1-2 short paragraphs; level-appropriate language (primary: short concrete sentences; secondary/advanced: more technical); cites the student's material ("como dice tu libro en la página 45"); praise effort and reasoning; never compares; target language for English/other languages with Spanish support by level; never gives the final answer of homework before the student produces one; stays on educational topics; never asks for personal data; greets by name and connects with the previous session; closes with a concrete achievement and next step.

## 7. Grading (M6)

| ID | Requirement |
|---|---|
| BE-GRD-01 | Rule graders for `single_choice`, `multiple_choice`, `true_false_justify` (choice part), `fill_blanks` (normalized: case, accents configurable per subject: Spanish orthography questions keep accents), `ordering`, `matching`. |
| BE-GRD-02 | Math grader: answers and each typed step are parsed with mathjs; equivalence via simplification + numeric sampling. Fractions compared exactly. |
| BE-GRD-03 | LLM grader (`GRADER` model, strict JSON): open answers, justifications, procedures and photo answers. Input: question, rubric, answer key, student answer (text or image). Output: `{score 0-1, correct, feedback (Spanish, age-appropriate), steps[{ok, comment}], misconceptionTags[]}`. Math results inside are re-checked with mathjs. |
| BE-GRD-04 | Every graded answer updates mastery (section 8) and `misconceptions` (upsert by tag). |
| BE-GRD-05 | Assessments: 5-10 questions per topic, mixed types, adaptive difficulty (correct → +1, wrong → −1, range 1-3), at least one question per pillar. Practice mode returns feedback per question; mock exam returns results at submit, optional timer. A wrong answer schedules a similar question later (new `questions` row, same objective). |
| BE-GRD-06 | Mock exams before calendar exams use the event's `school_event_topics`. |
| BE-GRD-07 | Question bank: reuse a student's unseen questions for an objective before generating new ones. |

## 8. Mastery and progress (M7)

`packages/engine/mastery.ts`, thresholds from `app_settings.mastery`.

| ID | Requirement |
|---|---|
| BE-ENG-01 | Score update per graded evidence: `expected = 1 / (1 + e^(-(score - D[d]) / 15))`, `D = {1: 35, 2: 60, 3: 85}`; `score += K · w · (result − expected)`, `K = 20`, `w`: session_check 0.5, practice 1.0, mock_exam 1.2; clamp 0-100. |
| BE-ENG-02 | Status: `not_seen` (no evidence) → `in_progress`; `needs_reinforcement` when set by BE-ENG-12 or score < 40 after ≥ 3 evidences; `mastered` when ≥ 2 assessment results on that objective ≥ 80% on dates ≥ 2 days apart (scope definition). Mastered drops to `in_progress` if a later assessment < 60%. |
| BE-ENG-03 | FSRS (ts-fsrs) card per objective; rating from result: < 0.5 Again, < 0.7 Hard, < 0.9 Good, else Easy. `next_review_at` drives review tasks. |
| BE-ENG-04 | Every change writes `mastery_events` (for the "avance" chart). |
| BE-ENG-05 | Achievements: objective mastered, topic mastered, hard topic overcome (was `needs_reinforcement`, now mastered), weekly goal met. Guardian gets an achievement notification. No rankings, no time-based badges. |

## 9. Planner (M8, basic)

| ID | Requirement |
|---|---|
| BE-PLN-01 | `plan.generate(student, weekStart)` is a pure function in `packages/engine/planner.ts`: inputs availability, events in the next 21 days with topics, mastery, due reviews, preferences; output tasks with time slots. |
| BE-PLN-02 | Priority per objective = `urgency × (100 − mastery)/100 + review_due_bonus`, `urgency = 1 / max(1, days_to_exam)`; objectives without an exam get urgency 0.05. |
| BE-PLN-03 | With an exam in ≤ 7 days, every available day until the exam has at least one task on that exam's topics, and a `mock_exam` task 1-2 days before (scope AC). |
| BE-PLN-04 | Tasks fill availability slots; lesson 15/25/30 min by level; reviews 10 min; never outside availability or quiet hours. |
| BE-PLN-05 | Jobs: nightly regeneration of the current week (status `proposed` unless an approved plan exists, in which case only add urgent tasks and notify `plan_updated`); regenerate after a new exam event or a mastery status change to `needs_reinforcement`. |
| BE-PLN-06 | Guardian can approve, move or skip tasks; moving keeps the task and marks the old slot `moved`. |

## 10. Safety (scope §6.3, §10)

| ID | Requirement |
|---|---|
| BE-SAF-01 | Every student message is screened by a Haiku classifier (categories: distress, self_harm, abuse, bullying, inappropriate_content, personal_data, off_topic). Runs in parallel with the tutor call. |
| BE-SAF-02 | On `self_harm`/`abuse`/`distress` with severity ≥ medium: the next tutor message follows the approved protocol text (warm, gives help resources such as PANI lines, no investigation), a `safety_alerts` row is created, the guardian is notified immediately (push + email in Phase 2, bypassing quiet hours for `high`). Protocol text is a reviewed static template, not model-generated. **Interim rule (product owner decision 2026-12-03, pending professional review of the safety protocol):** `abuse` alerts are routed to platform admins only: the `safety_alerts` row is created (status `open`, shown in the admin queue), the child still gets the protocol text, but no guardian notification is sent (no push, no email, no model-written `notify_guardian` note). Fail safe until the review: (a) an `abuse` finding at any severity (classifier or `flag_safety`) stores an admin-only alert; (b) a turn with an `abuse` finding stores no other alert (their excerpt is the same disclosure) and sends no guardian notification of any kind, `distress` included; (c) once a session has an `abuse` alert, no later turn of that session sends a `tutor_note` or a `safety` notification to the guardian (alerts are still stored). Guardians cannot list, read or update `abuse` alerts or their excerpts (API and RLS), and no guardian-visible surface (data export, audit log) reveals them. Outside those cases `distress`/`self_harm` keep the guardian alert. |
| BE-SAF-03 | `personal_data`: the tutor reminds the student not to share personal data; the message content is not stored in summaries. |
| BE-SAF-04 | Output filter: the tutor prompt forbids non-educational and age-inappropriate content; refusals are handled gracefully (server-side fallback enabled; user sees a neutral redirect message). |
| BE-SAF-05 | Guardians can read all conversations of their children (audit logged). Interim (see BE-SAF-02): guardian views expose no safety alert or flag metadata for `abuse`; whether the guardian may read the messages of an `abuse` case is an open question for the professional review. |
| BE-SAF-06 | The routing rule (protocol categories, guardian notification, admin-only categories) lives only in apps/api `lib/safety-policy.ts`. A tutor turn stores its alerts in the same transaction as the flagged message (`commitTurn`, BE-TUT-03) and applies the BE-SAF-02 rule there. `raiseSafetyAlert` (`modules/safety/privileged/alerts.ts`) is for alerts raised outside a turn: it creates the `safety_alerts` row (excerpt ≤ 280 chars) and, for BE-SAF-02 cases only (never for `abuse`, BE-SAF-02 interim rule), one `safety` push per guardian (`dedupe_key`, `data.bypassQuietHours` for `high`, generic i18n text without content), then sets `guardian_notified`. `GET /v1/safety-alerts?status&studentId` (guardian, newest first, ≤ 100; the read is audit logged as `read.safety_alerts`) and `PATCH /v1/safety-alerts/:id {status:'reviewed'}` (sets `reviewed_by`, `reviewed_at`; idempotent). Interim (BE-SAF-02, pending professional review): guardians never see `abuse` alerts: the list excludes them and `PATCH` on one returns `NOT_FOUND`; RLS enforces the same. |

## 10b. Privacy requests (scope §10, DB-30, DB-33, DB-35)

| ID | Requirement |
|---|---|
| BE-PRV-01 | `POST /v1/students/:id/export` (guardian) → 202 `DataRequest` (`kind=export`); reuses a pending/running one. Job `export.student` writes `exports/{family_id}/{request_id}.zip` with `datos.json` (every row of the student's data, without `pin_hash`, `llm_content`, embeddings or answer keys) and `fotos/` (material pages, photo answers). The download is a signed URL valid until `completed_at + 24 h` (`app_settings.retention.exportLinkHours`); `retention.purge` then removes the object. Audit: `export.student.requested`, `export.student`. Interim (BE-SAF-02): admin-only (`abuse`) alerts are left out of `datos.json`; whether a right-of-access request must include them is open for legal review. |
| BE-PRV-02 | `DELETE /v1/students/:id` (guardian) → 202 `DataRequest` (`kind=delete_student`). Job `delete.student`: storage first (`materials/{family_id}/{material_id}/…`, page and answer photos, the student's export ZIPs), then `delete from students` (cascade, incl. embeddings), `ai_usage.student_id` cleared, request `done`. Audit: `delete.student.requested`, `delete.student`. |
| BE-PRV-03 | `POST /v1/families/me/close {confirmFamilyName}` (family owner only; the typed name must match, case-insensitive) sets `families.closed_at` (kept if already closed) and records a `delete_family` request. `retention.purge` (daily) runs `delete.family` for families closed more than `app_settings.retention.closedFamilyDays` (90) days ago: storage prefixes `materials/{family_id}/` and `exports/{family_id}/`, then `delete from families` (cascade). The `delete.family` audit row survives (no FK). Supabase `auth.users` rows are not deleted by this job (open point). |
| BE-PRV-04 | `GET /v1/data-requests` (newest first, ≤ 100) and `GET /v1/data-requests/:id` (guardian, RLS): status, timestamps and the export `download {url, expiresAt}` while valid. Never the storage path or error text. `data_requests` and `audit_log` are written only by the server (service role, `privacy` actor). |

## 10c. Admin panel API (M12)

| ID | Requirement |
|---|---|
| BE-ADM-01 | `/v1/admin/*` requires a Supabase user whose profile has `role = admin` (else `FORBIDDEN`). Handlers use the service role; every read of family data writes one `audit_log` row per family (`actor_role = admin`), visible to that family's guardians, except rows on a `safety_alert` the guardian cannot see (BE-SAF-02 interim, RLS in `20261203010000`). |
| BE-ADM-02 | `GET /v1/admin/families?limit&cursor` (summary: counts, budget, spend this UTC month) and `GET /v1/admin/families/:id` (guardians, students, data requests). |
| BE-ADM-03 | `GET /v1/admin/usage?from&to&familyId?` (UTC dates, ≤ 366 days): totals, by day, by model, by feature, top 20 families (ids). |
| BE-ADM-04 | `GET /v1/admin/safety-alerts?status&severity&limit&cursor` without excerpts (unreviewed `abuse` alerts first, since admins are their only recipients under the BE-SAF-02 interim rule; then newest first); `GET /v1/admin/safety-alerts/:id` returns the excerpt and logs `admin.view_safety_alert_excerpt` (FE-ADM-04); `PATCH …/:id {status:'reviewed'}`. |
| BE-ADM-05 | Curriculum templates: `GET /v1/admin/curriculum?countryCode&subjectId&grade`, `POST /v1/admin/curriculum/topics`, `PATCH/DELETE /v1/admin/curriculum/topics/:id` (objectives replaced as a list; student topics keep working, links set null). |
| BE-ADM-06 | `GET /v1/admin/budgets` (current UTC month, highest spend ratio first, level `ok/warning/exceeded` per BE-AI-04) and `PUT /v1/admin/budgets/:familyId {monthlyBudgetUsd}` (audited with old/new value). |

## 11. Calendar (M2) and email (M9, Phase 2)

| ID | Requirement |
|---|---|
| BE-CAL-01 | `CalendarProvider` interface in `packages/calendar`: `sync(conn): Promise<NormalizedEvent[]>`, `listEvents(range)`, `listTasks(range)`. Adapters Phase 1: `manual`, `ical_url`, `ical_file`, `csv_file`. Cloud Campus adapter only after Phase 0 confirms access. No credential scraping. |
| BE-CAL-02 | `NormalizedEvent`: `{sourceRef, type, subjectCode?, title, description?, startsAt, endsAt?, allDay, topics?: string[]}`. Upsert by `(connection_id, source_ref)`; events removed at source → `cancelled`. |
| BE-CAL-03 | iCal URL sync every 6 h + on demand. Subject detection from title via Haiku with confirmation for low confidence (status `proposed`). |
| BE-CAL-04 | CSV template: `fecha,hora,tipo,materia,titulo,temas,estudiantes`. Import shows a preview before confirm. |
| BE-EML-01 | (Phase 2) Forwarding inbox via Resend inbound: `familia-<id>@in.tutoria.app`. Only senders in `allowed_senders` are processed; others dropped without storing. |
| BE-EML-02 | (Phase 2) Haiku classifies (exam, assignment, notice, event, payment, other), extracts dates/subjects; low confidence → `pending_confirmation` for the guardian. Store summary only (DB-32). |

## 12. Notifications (M10)

| ID | Requirement |
|---|---|
| BE-NOT-01 | Types: `daily_session`, `exam_upcoming` (3 days and 1 day before), `plan_updated`, `achievement`, `pillar_to_reinforce`, `safety`, `new_notice` (Phase 2), `weekly_summary` (Phase 2, email). |
| BE-NOT-02 | Defaults: student gets `daily_session`; guardian gets `exam_upcoming`, `achievement`, `pillar_to_reinforce`, `safety`, `new_notice`. Editable per recipient. |
| BE-NOT-03 | Dispatcher job every minute: sends due `scheduled` notifications via Expo Push; respects quiet hours (reschedule to end of quiet hours) except `safety` high; respects `students.max_notifications_per_day` (extra → `suppressed`). `dedupe_key` prevents duplicates. |
| BE-NOT-04 | Invalid Expo tokens (DeviceNotRegistered) are disabled. |

## 13. AI layer (packages/ai)

| ID | Requirement |
|---|---|
| BE-AI-01 | Model IDs only in `models.ts`: `TUTOR = claude-opus-5-5 (effort low)`, `GRADER = claude-opus-5-5 (effort medium)`, `EXTRACT = claude-opus-5-5`, `CLASSIFY = claude-haiku-5-5`, `SUMMARIZE = claude-haiku-5-5`, embeddings `voyage multilingual 1024`. |
| BE-AI-02 | All calls go through `callClaude(feature, familyId, studentId, params)` which: checks the monthly budget, applies prompt caching (system + tools stable, volatile data after the last breakpoint), enables server-side refusal fallbacks, retries 429/5xx with backoff (max 3), writes `ai_usage` with tokens and cost. |
| BE-AI-03 | Structured output via strict tool schemas or `output_config.format`; inputs validated with Zod before use. |
| BE-AI-04 | Budget: at 80% of `ai_monthly_budget_usd` notify guardian + admin; at 100% return `AI_BUDGET_EXCEEDED` for new sessions (an in-progress session may finish). Hourly job `usage.budget_check`: UTC month (same as `family_ai_spend_month`), one `budget_warning` push per guardian per month (`dedupe_key`); admins get the `usage.budget_warning` structured log event (alerting) and `GET /v1/admin/budgets`. |
| BE-AI-05 | Session summaries (`session.summarize` job, Haiku): ≤ 80 words, what was covered, what was hard, next step. Stored in `tutoring_sessions.summary`, loaded at the start of the next session. |
| BE-AI-06 | Evals in `packages/ai/evals/<subject>/<level>/*.yaml`: input transcript + student profile + expectations (deterministic checks: one question per message, no final answer leak, cites material, language level; plus an LLM-judge rubric). `pnpm evals` prints pass rate per subject/level. CI runs the affected subset when files in `packages/ai/prompts` change. Gate: ≥ 90% pass for Español, Matemáticas, Estudios Sociales, Inglés × primary, secondary (scope AC). |

## 14. Jobs (pg-boss)

| Queue | Trigger | Notes |
|---|---|---|
| `material.extract` | material created | retry 3, timeout 120 s |
| `material.embed` | material confirmed | |
| `material.sweep` | every 5 min | re-sends extract/embed jobs whose send was lost (the API enqueues after commit) and budget-blocked embeddings once under budget; fails materials stuck in `processing` |
| `session.summarize` | session ended or idle 30 min | idle sessions → `paused` |
| `plan.generate` | nightly 02:00 family TZ, events/mastery changes | |
| `calendar.sync` | every 6 h per connection | |
| `notify.schedule` | nightly | creates `daily_session` / `exam_upcoming` rows |
| `notify.dispatch` | every minute | |
| `export.student`, `delete.student`, `delete.family` | data requests | audit logged |
| `retention.purge` | daily | DB-30 |
| `usage.budget_check` | hourly | BE-AI-04 |

## 15. Non-functional

- Performance: first tutor token < 3 s p90; photo processing < 20 s p90; API p95 < 300 ms for non-AI endpoints.
- Availability 99.5%: 2 API machines, health checks, graceful SSE shutdown; AI outage → `AI_UNAVAILABLE` with retry.
- Scale: designed for 1,000 active students (pilot) to 50,000 without architecture change: stateless API, queue workers scale horizontally, pgvector HNSW, all queries indexed by `student_id`.
- Backups: Supabase daily backups, 30 days (Pro plan + PITR optional).
- Security: TLS everywhere, secrets in Fly/Vercel/EAS secrets, `TOKEN_ENCRYPTION_KEY` rotation via `key_version`, dependency scanning in CI.

## 16. Testing

| Layer | Tool | Must cover |
|---|---|---|
| Engine (state machine, mastery, planner) | Vitest | every transition, thresholds, scope AC "exam in 7 days → daily sessions" |
| Graders | Vitest | each question type; math equivalence table |
| API modules | Vitest + local Supabase | each endpoint happy path + auth/consent errors |
| RLS | `supabase/tests/rls_isolation.sql` | every reachable table (DB-05) |
| Contracts | Vitest | no answer-key fields in client-facing schemas (BE-TUT-05) |
| Tutor quality | `pnpm evals` | BE-AI-06 |

## 17. Environment variables

`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWKS_URL`, `STUDENT_TOKEN_PRIVATE_KEY`, `ANTHROPIC_API_KEY`, `VOYAGE_API_KEY`, `TOKEN_ENCRYPTION_KEY`, `EXPO_ACCESS_TOKEN`, `RESEND_API_KEY`, `SENTRY_DSN`, `TRUST_X_FORWARDED_FOR` (optional, default `false`), `CORS_ALLOWED_ORIGINS` (optional, default empty, BE-X-11), Phase 2: `GOOGLE_OAUTH_CLIENT_ID/SECRET`, `MS_GRAPH_CLIENT_ID/SECRET` (only if OAuth email is chosen over forwarding).
