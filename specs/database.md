# Database spec

Status: Draft for review · Owner: Developer B · Source of truth: `supabase/migrations/20261201000000_init.sql`
Verified: the migrations apply cleanly on Postgres 16 and on the Supabase local stack with Postgres 17 (17.12, `supabase/config.toml`). `supabase/tests/rls_isolation.sql` covers every table in `public` (DB-05): it fails if a table lacks enabled+forced RLS, if a table has no expectation in the test, or if a view is not `security_invoker`; with fixtures for two families and two siblings in every table it checks, for a guardian, a student, no claims and an admin claim without a family, exact visible row counts per the §4 matrix, no cross-family or sibling rows, inserts/updates/deletes of other families' or siblings' rows rejected, answer keys and secrets not readable, and student rows that point at a sibling's data rejected. Student hard-delete cascade verified.

## 1. Principles

| ID | Requirement |
|---|---|
| DB-01 | Every tenant row has `family_id`. RLS reads identity from `request.jwt.claims` via `app.current_family_id()`, `app.current_student_id()`, `app.current_app_role()`. |
| DB-02 | RLS is **enabled and forced** on every table in `public`. A table without policies is service-only. |
| DB-03 | Student references use composite FKs `(student_id, family_id) → students(id, family_id)` so a row can never point at another family's student. Same for topics, objectives, sessions, assessments, events. |
| DB-04 | The API sets claims per transaction (`withUserContext`). Workers use the service role and filter by `family_id` explicitly. |
| DB-05 | `supabase/tests/rls_isolation.sql` must cover every table that students or guardians can reach. CI fails if it fails. |
| DB-10 | `consents` is append-only (update blocked by trigger); latest state is the `current_consents` view. Revocation is a new row with `granted = false`. |
| DB-11 | Students are not `auth.users`. Student mode uses `devices` (paired by a guardian) + `students.pin_hash` (argon2id). |
| DB-13 | Guardian PIN: `profiles.pin_hash` (argon2id, nullable, set by the API). PIN lockouts live in `pin_attempts (family_id, device_id, subject_kind 'student'\|'guardian', subject_id, failed_count, locked_until, lockout_count, last_failed_at)` (`lockout_count`/`last_failed_at` for escalating lockouts, BE-AUTH-05, `20261219000100_persistent_limits`), unique per device+subject, service-only (RLS forced, no policies), cascade on family and device delete. Added by a new migration; the init migration is not edited. |
| DB-14 | Student refresh tokens: `student_refresh_tokens (family_id, device_id, student_id, token_hash, expires_at, rotated_at, revoked_at)`, SHA-256 of an opaque random token, single use (rotation; reuse of a rotated token revokes the chain), revoked with the device, service-only (RLS forced, no policies), cascade on family, device and student delete. `pin_attempts` also carries generated `student_id`/`profile_id` columns so lockout rows cascade with their subject. |
| DB-17 | `students.school_name` (nullable text, 1-120 chars): free-text school typed by a guardian when it is not in the global `schools` catalog (M01-R05). Check `school_id is null or school_name is null`: one or the other. Kept as typed so it can be matched to a catalog school later (set `school_id`, clear the name). Added by migration `20261201150000_student_school_name`, which also enables `unaccent` (schema `extensions`) for the catalog search (BE-AUTH-13). Under DB-16 column grants, `school_name` is granted select/insert/update to `authenticated` (`20261202050200_student_school_name_grants`); the student export includes it. |
| DB-18 | `students.interests` holds only ids from `INTEREST_IDS` (packages/contracts), at most 3 (check `students_interests_known`; the empty default stays valid, the API requires 1-3 on create, BE-AUTH-02). `students.interest_other` (nullable text, 1-40 chars): free-text extra interest typed by a guardian (M01-R05); student content, prompt wording only, never logged. Added by migration `20261201160000_student_interests`. Changing the interest list needs a new migration replacing the check. Under DB-16 column grants, `interest_other` is granted select/insert/update to `authenticated` (`20261202050300_student_interest_other_grants`); the student export includes it. |
| DB-12 | Answer keys, rubrics and explanations are in `question_keys` (service-only). `questions.body` must be safe to send to the client. |
| DB-15 | Server-only columns, enforced with column privileges on role `authenticated` (`20261201202355_server_only_columns.sql`): `session_messages.llm_content` and `session_messages.turn_events` (stored SSE result of a tutor turn for BE-TUT-02 replay, `20261202020000_session_turn_events.sql`) cannot be selected, inserted or updated (so `select *` on `session_messages` is rejected: list columns); `answers` grading fields (`score`, `is_correct`, `feedback`, `grading`, `graded_by`, `graded_at`) cannot be inserted or updated, only read. The tutor pipeline and the graders write them through a service-role path filtered by `family_id`. A column added later to these tables needs an explicit grant. |
| DB-16 | PIN hashes are server-only (`20261202050000_pin_hash_server_only.sql`): role `authenticated` cannot select, insert or update `profiles.pin_hash` or `students.pin_hash` (a 4-6 digit PIN hash read by a guardian or student could be brute-forced offline, skipping the lockout). Both tables expose a generated `has_pin` boolean instead. The API reads and writes the hashes only with the service role in `apps/api/src/modules/auth/privileged`, filtered by `family_id`. Column privileges: a column added later to `profiles` or `students` needs an explicit grant. |
| DB-19 | Tutor history is append-only for clients (`20261219000000_session_messages_append_only.sql`): role `authenticated` has no `UPDATE` on `session_messages`. A student may insert only `role = 'student'` messages in her own sessions and delete only those of an unfinished turn (`llm_content is null`; `commitTurn` fills it), which is how the API removes the student message of a turn that failed before commit (BE-TUT-02). A guardian only reads. No client deletes `tutoring_sessions` (its cascade would remove the history); student deletion and family purge use the service role. Tutor rows and turn results are written only by the service role in `apps/api/src/modules/tutoring/privileged`, filtered by `family_id`. |
| DB-23 | Shared request limits (`20261219000100_persistent_limits.sql`), service-only (RLS forced, no policies, no client grants), written by `apps/api/src/modules/limits/privileged` (`actor: 'limits'`). `api_rate_limits (key_hash, count, reset_at)`: fixed-window counters for BE-X-07; only the SHA-256 of `bucket:subject` is stored (the subject is a user id or client IP), so the table holds no family data and has no `family_id`. `api_idempotency_keys (key_hash, family_id, student_id, auth_user_id, fingerprint, status, body, content_type, expires_at)`: stored responses for BE-X-08; a response can hold family data, so the row cascades on family, student and auth-user delete, and `delete.student` also drops the family's entries (a guardian's response can name the student without a `student_id`). Lookup is by key hash only, since the owner can change between a try and its retry (onboarding). `retention.purge` deletes expired rows of both tables. |
| DB-20 | Curriculum is two-level: global `template_topics/template_objectives` (admin), and per-student `topics/learning_objectives`. **A learning objective is a "pilar".** |
| DB-21 | `school_events` belong to the family; `school_event_students` targets students; `school_event_topics` lists evaluated topics. |
| DB-22 | Coverage = per subject: objectives total / seen (`mastery.seen_in_session`) / assessed / mastered / to reinforce (`subject_coverage` view). |
| DB-30 | Retention: when `families.closed_at` + 90 days passes, the `retention.purge` job hard-deletes the family (rows cascade) and its storage prefix. Period configurable (`app_settings.retention.closedFamilyDays`; export links: `exportLinkHours`, default 24). |
| DB-31 | Data minimization: no national ID, address or face photos. `students.display_name` is a first name or nickname. |
| DB-32 | Email: only extracted facts (`processed_emails`: subject, sender, date, category, summary, extracted JSON). Never the full body. |
| DB-33 | `audit_log` is append-only. Required for: guardian reading conversations, exports, deletions, any admin/support access to a family. |
| DB-34 | Secrets are stored only in `integration_secrets.ciphertext` (AES-256-GCM, key from `TOKEN_ENCRYPTION_KEY`, `key_version` for rotation). |
| DB-35 | Deleting a student removes: all rows (cascade), storage objects under `materials/{family_id}/…` for that student, and embeddings (they are rows in `material_chunks`). Done by job `delete.student`, logged in `data_requests` and `audit_log`. `safety_alerts.reviewed_by` is `on delete set null` and `safety_alerts.family_id` cascades from `families` (`20261202050100_privacy_safety_admin.sql`), so a family purge never fails on a reviewed alert. |

## 2. Entity overview

```
families ─┬─ profiles (guardians; admins have family_id null) ── auth.users
          ├─ students ─┬─ student_subjects ── subjects (global)
          │            ├─ topics ── learning_objectives (= pillars) ─┐
          │            │      └─ template_topics/objectives (global, optional link)
          │            ├─ materials ─ material_pages, material_chunks (pgvector)
          │            ├─ uploads (signed-upload tickets; calendar imports have no student)
          │            ├─ tutoring_sessions ─ session_pillars, session_messages
          │            ├─ questions ─ question_keys (service-only)
          │            ├─ assessments ─ assessment_items ; answers
          │            ├─ mastery, mastery_events, misconceptions, achievements
          │            └─ study_availability, study_plans ─ study_tasks
          ├─ consents (append-only), devices, push_tokens
          ├─ school_terms, calendar_connections, school_events ─ event_students, event_topics
          ├─ email_connections ─ processed_emails          (Phase 2)
          ├─ integration_secrets (service-only)
          ├─ notification_preferences, notifications
          ├─ safety_alerts, data_requests
          └─ ai_usage (service-only), audit_log (append-only)
schools, subjects, template_*, app_settings: global
```

46 tables, 3 views (`current_consents`, `subject_coverage`, `family_ai_spend_month`).

## 3. Mapping to scope section 9

| Scope entity | Here |
|---|---|
| Family | `families` (+ quiet hours, AI budget, closed_at) |
| User (guardian/student/admin) | `profiles` (adults) + `students` (minors, no auth user) |
| StudentProfile | `students` |
| Consent | `consents` (+ view `current_consents`) |
| School | `schools` |
| CalendarConnection | `calendar_connections` + `integration_secrets` |
| SchoolEvent | `school_events` + `school_event_students` + `school_event_topics` |
| Subject | `subjects` (global) + `student_subjects` |
| LearningObjective | `learning_objectives` (per student, = pillar) grouped by `topics`; optional link to `template_*` |
| Material / MaterialChunk | `materials` + `material_pages` + `material_chunks` (embedding 1024, Spanish FTS for hybrid search) |
| TutoringSession / Message | `tutoring_sessions` (+ `engine_state`), `session_pillars`, `session_messages` |
| Assessment / Question / Answer | `assessments`, `assessment_items`, `questions`, `question_keys`, `answers` |
| Mastery | `mastery` (+ FSRS card, next review) + `mastery_events` (history) |
| StudyPlan / StudyTask | `study_plans`, `study_tasks`, `study_availability` |
| EmailConnection / ProcessedEmail | `email_connections` (forwarding/gmail/outlook), `processed_emails` |
| Notification | `notifications` (+ `notification_preferences`) |
| AIUsage | `ai_usage` (+ view `family_ai_spend_month`) |
| AuditLog | `audit_log` |
| (new) | `devices`, `push_tokens`, `misconceptions`, `achievements`, `safety_alerts`, `data_requests`, `school_terms`, `app_settings` |

## 4. Access matrix (RLS)

| Table group | Guardian (own family) | Student (self) | Service role |
|---|---|---|---|
| families, school_terms, school_events | read/write | read | all |
| students | read/write all in family | read self | all |
| profiles | read family adults, update self, insert own guardian profile in own family (onboarding, `guardian_self_insert`) | none | all |
| consents, devices, calendar/email connections, processed_emails, safety_alerts | read/write | none | all |
| safety_alerts with `category = 'abuse'` (interim, BE-SAF-02, pending professional review) | none | none | all |
| topics, objectives, mastery*, misconceptions, achievements, plans, questions, availability | read/write | read own | all |
| materials, chunks, uploads, sessions, pillars, assessments, items, answers, study_tasks | read/write | read/write own | all |
| session_messages (DB-19) | read | read own; insert own `student` messages, delete them while the turn is unfinished | all |
| notifications | read/write | read own | all |
| audit_log, data_requests | read (audit_log: not rows on a `safety_alert` the guardian cannot read, BE-SAF-02 interim) | none | all |
| question_keys, integration_secrets, ai_usage, pin_attempts, student_refresh_tokens, api_rate_limits, api_idempotency_keys | none | none | all |
| subjects, schools, template_*, app_settings | read | read | all |

Note: RLS protects **between families and between siblings**. A student's write is accepted only if every student-owned row it references (topic, objective, material, session, assessment, question, plan) is also the student's (`20261201200000_rls_hardening.sql`). Server-only columns (DB-15) are not writable by guardians or students. It does not stop a student from writing their own rows; the API is the only client and enforces business rules.

## 5. Vector search

- `material_chunks.embedding vector(1024)` with HNSW cosine index; `fts` Spanish tsvector for hybrid search.
- Retrieval query (service in `packages/ai`): top-k by cosine filtered by `student_id` and, when known, `objective_ids && $objectives`, re-ranked with FTS rank. Always filtered by student: never search across students.
- If the embedding model changes dimension, add a new column + backfill job; do not alter in place.

## 6. Migrations workflow

- `supabase migration new <name>` → write SQL → `pnpm db:reset` → `pnpm db:types` → `pnpm db:test`.
- Never edit an applied migration. Destructive changes go in two steps (add + backfill, then drop).
- Subject catalog (Español, Matemáticas, Estudios Sociales, Ciencias, Inglés, Francés): a data migration (`20261204000100_subjects_catalog.sql`), so it exists in every environment, not only after a local `db reset`.
- Seed (`supabase/seed.sql`, local only): demo family with two students, sample template curriculum for the pilot grades.

## 7. Open points

- Confirm pilot grade range (the `grade` check allows 1-13).
- Is a second guardian invited by email in Phase 1? (Schema supports it; flow not specified yet.)
- pg-boss creates its own `pgboss` schema; it must not be exposed through PostgREST (we do not use PostgREST from clients anyway).
