-- =============================================================================
-- TutorIA - initial schema (Phase 1 / MVP + Phase 2 placeholders)
-- Spec: specs/database.md   Requirement IDs referenced as [DB-xx]
--
-- Conventions
--   * Every tenant-owned row carries family_id (denormalized) so RLS is a single
--     equality check. Composite FKs (student_id, family_id) keep it consistent.
--   * Students are NOT auth.users. The API authenticates guardians (Supabase
--     Auth) and students (PIN + paired device, API-issued token), then runs each
--     request in a transaction with:
--        set local role authenticated;
--        select set_config('request.jwt.claims', '<json>', true);
--     Claims: { sub, app_role: guardian|student|admin, family_id, student_id? }
--   * Secrets (OAuth tokens, iCal private URLs) and answer keys live in tables
--     with RLS enabled and NO policies -> only service_role can read them.
--   * Hard delete is real: ON DELETE CASCADE from families/students. Storage
--     objects and embeddings are removed by the delete.student job.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists vector with schema extensions;

create schema if not exists app;

-- -----------------------------------------------------------------------------
-- Claims helpers [DB-01]
-- -----------------------------------------------------------------------------
create or replace function app.claims() returns jsonb
language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create or replace function app.current_family_id() returns uuid
language sql stable as $$ select nullif(app.claims()->>'family_id', '')::uuid $$;

create or replace function app.current_student_id() returns uuid
language sql stable as $$ select nullif(app.claims()->>'student_id', '')::uuid $$;

create or replace function app.current_app_role() returns text
language sql stable as $$ select app.claims()->>'app_role' $$;

create or replace function app.is_guardian() returns boolean
language sql stable as $$ select app.current_app_role() = 'guardian' $$;

create or replace function app.is_student() returns boolean
language sql stable as $$ select app.current_app_role() = 'student' $$;

grant usage on schema app to authenticated, service_role;
grant execute on all functions in schema app to authenticated, service_role;

create or replace function app.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type app_role            as enum ('guardian', 'student', 'admin');
create type school_level        as enum ('primary', 'secondary', 'advanced');
create type consent_type        as enum ('terms', 'privacy_policy', 'minor_profile', 'ai_processing', 'calendar_access', 'email_access');
create type calendar_provider   as enum ('manual', 'ical_url', 'ical_file', 'csv_file', 'cloudcampus');
create type email_provider      as enum ('forwarding', 'gmail', 'outlook');
create type connection_status   as enum ('active', 'error', 'disabled');
create type event_type          as enum ('exam', 'assignment', 'project', 'holiday', 'meeting', 'activity', 'notice');
create type event_source        as enum ('manual', 'ical', 'csv', 'cloudcampus', 'email');
create type event_status        as enum ('proposed', 'confirmed', 'cancelled');
create type material_kind       as enum ('photo', 'pdf', 'document');
create type material_status     as enum ('uploaded', 'processing', 'needs_confirmation', 'ready', 'failed');
create type topic_source        as enum ('material', 'template', 'manual');
create type mastery_status      as enum ('not_seen', 'in_progress', 'needs_reinforcement', 'mastered');
create type session_status      as enum ('active', 'paused', 'completed', 'abandoned');
create type pillar_status       as enum ('pending', 'in_progress', 'understood', 'needs_reinforcement', 'skipped');
create type message_role        as enum ('student', 'tutor', 'system_event');
create type question_type       as enum ('single_choice', 'multiple_choice', 'true_false_justify', 'short_answer',
                                         'open_answer', 'fill_blanks', 'ordering', 'matching', 'math_procedure', 'photo_answer');
create type question_origin     as enum ('session', 'assessment', 'bank');
create type assessment_mode     as enum ('practice', 'mock_exam');
create type assessment_status   as enum ('in_progress', 'submitted', 'graded', 'abandoned');
create type grader_kind         as enum ('rule', 'math', 'llm');
create type plan_status         as enum ('proposed', 'approved', 'superseded');
create type task_kind           as enum ('lesson', 'practice', 'review', 'mock_exam');
create type task_status         as enum ('pending', 'done', 'skipped', 'moved');
create type notification_channel as enum ('push', 'email', 'whatsapp');
create type notification_status as enum ('scheduled', 'sent', 'suppressed', 'failed', 'cancelled');
create type safety_severity     as enum ('low', 'medium', 'high');
create type safety_status       as enum ('open', 'guardian_notified', 'reviewed');
create type data_request_kind   as enum ('export', 'delete_student', 'delete_family');
create type data_request_status as enum ('pending', 'running', 'done', 'failed');

-- =============================================================================
-- M1 Accounts, profiles and consent
-- =============================================================================
create table families (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null,
  country_code          char(2) not null default 'CR',
  timezone              text not null default 'America/Costa_Rica',
  locale                text not null default 'es-CR',
  plan                  text not null default 'pilot',
  quiet_hours_start     time not null default '20:00',
  quiet_hours_end       time not null default '06:30',
  ai_monthly_budget_usd numeric(10,2) not null default 20.00,
  closed_at             timestamptz,            -- retention clock for [DB-30]
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

-- Adults (guardians, platform admins). 1:1 with auth.users.
create table profiles (
  id            uuid primary key default gen_random_uuid(),
  auth_user_id  uuid not null unique references auth.users(id) on delete cascade,
  family_id     uuid references families(id) on delete cascade,  -- null for admins
  role          app_role not null check (role in ('guardian', 'admin')),
  display_name  text not null,
  email         text not null,
  locale        text not null default 'es-CR',
  is_family_owner boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (role = 'admin' or family_id is not null)
);
create index on profiles (family_id);

create table schools (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,
  country_code       char(2) not null default 'CR',
  calendar_provider  calendar_provider,
  email_domains      text[] not null default '{}',
  created_at         timestamptz not null default now()
);

create table students (
  id                    uuid primary key default gen_random_uuid(),
  family_id             uuid not null references families(id) on delete cascade,
  display_name          text not null,           -- first name / nickname only [DB-31]
  birth_date            date not null,
  grade                 smallint not null check (grade between 1 and 13),
  level                 school_level not null,
  school_id             uuid references schools(id) on delete set null,
  primary_language      text not null default 'es',
  interests             text[] not null default '{}',
  preferences           jsonb not null default '{}',  -- {moreExamples, moreVisual, shortSessions, sessionMinutes}
  avatar                text,
  pin_hash              text,                     -- argon2id, set by the API
  weekly_goal_minutes   smallint,
  max_notifications_per_day smallint not null default 3,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (id, family_id)
);
create index on students (family_id);

-- Append-only consent ledger [DB-10]
create table consents (
  id               uuid primary key default gen_random_uuid(),
  family_id        uuid not null references families(id) on delete cascade,
  student_id       uuid,
  consent_type     consent_type not null,
  document_version text not null,
  granted          boolean not null,              -- false row = revocation
  granted_by       uuid not null references profiles(id),
  ip_address       inet,
  user_agent       text,
  created_at       timestamptz not null default now(),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade
);
create index on consents (family_id, consent_type, created_at desc);

create view current_consents with (security_invoker = true) as
select distinct on (family_id, coalesce(student_id, '00000000-0000-0000-0000-000000000000'::uuid), consent_type)
       family_id, student_id, consent_type, document_version, granted, granted_by, created_at
from consents
order by family_id, coalesce(student_id, '00000000-0000-0000-0000-000000000000'::uuid), consent_type, created_at desc;

-- Devices paired by a guardian for "student mode" (PIN login) [DB-11]
create table devices (
  id                  uuid primary key default gen_random_uuid(),
  family_id           uuid not null references families(id) on delete cascade,
  paired_by           uuid not null references profiles(id),
  name                text not null,
  platform            text not null check (platform in ('ios', 'android', 'web')),
  refresh_token_hash  text not null,
  last_seen_at        timestamptz,
  revoked_at          timestamptz,
  created_at          timestamptz not null default now()
);
create index on devices (family_id);

create table push_tokens (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null references families(id) on delete cascade,
  profile_id    uuid references profiles(id) on delete cascade,
  student_id    uuid,
  device_id     uuid references devices(id) on delete cascade,
  expo_token    text not null unique,
  platform      text not null check (platform in ('ios', 'android', 'web')),
  disabled_at   timestamptz,
  created_at    timestamptz not null default now(),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade,
  check (num_nonnulls(profile_id, student_id) = 1)
);

-- =============================================================================
-- M4 Content map: global catalog + per-student topics/objectives [DB-20]
-- =============================================================================
create table subjects (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique,      -- spanish, math, social_studies, science, english, french...
  name_es      text not null,
  name_en      text not null,
  is_language  boolean not null default false,
  created_at   timestamptz not null default now()
);

-- Admin-managed reference curriculum (e.g. MEP programs). Optional alignment.
create table template_topics (
  id            uuid primary key default gen_random_uuid(),
  country_code  char(2) not null default 'CR',
  subject_id    uuid not null references subjects(id),
  grade         smallint not null,
  title         text not null,
  position      int not null default 0,
  official_ref  text,
  created_at    timestamptz not null default now()
);

create table template_objectives (
  id                 uuid primary key default gen_random_uuid(),
  template_topic_id  uuid not null references template_topics(id) on delete cascade,
  title              text not null,
  description        text,
  position           int not null default 0
);

create table student_subjects (
  student_id   uuid not null,
  family_id    uuid not null,
  subject_id   uuid not null references subjects(id),
  school_year  smallint not null,
  created_at   timestamptz not null default now(),
  primary key (student_id, subject_id, school_year),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade
);

-- A "tema". Belongs to one student. Built from material, template or by hand.
create table topics (
  id                 uuid primary key default gen_random_uuid(),
  family_id          uuid not null,
  student_id         uuid not null,
  subject_id         uuid not null references subjects(id),
  title              text not null,
  summary            text,
  grade              smallint not null,
  source             topic_source not null,
  template_topic_id  uuid references template_topics(id) on delete set null,
  term_label         text,                     -- e.g. "I Trimestre 2027"
  position           int not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, family_id),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade
);
create index on topics (student_id, subject_id);

-- Learning objective == "pilar" (3-6 per topic). Unit of coverage and mastery.
create table learning_objectives (
  id                     uuid primary key default gen_random_uuid(),
  family_id              uuid not null,
  topic_id               uuid not null,
  title                  text not null,
  description            text,
  position               int not null default 0,
  template_objective_id  uuid references template_objectives(id) on delete set null,
  created_at             timestamptz not null default now(),
  unique (id, family_id),
  foreign key (topic_id, family_id) references topics(id, family_id) on delete cascade
);
create index on learning_objectives (topic_id);

-- =============================================================================
-- M2 School calendar
-- =============================================================================
create table school_terms (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references families(id) on delete cascade,
  school_id   uuid references schools(id) on delete set null,
  name        text not null,
  starts_on   date not null,
  ends_on     date not null,
  check (ends_on >= starts_on)
);

create table calendar_connections (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references families(id) on delete cascade,
  provider        calendar_provider not null,
  label           text not null,
  config          jsonb not null default '{}',   -- non-secret settings only
  status          connection_status not null default 'active',
  last_synced_at  timestamptz,
  last_error      text,
  created_by      uuid not null references profiles(id),
  created_at      timestamptz not null default now()
);

create table school_events (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references families(id) on delete cascade,
  connection_id   uuid references calendar_connections(id) on delete set null,
  source          event_source not null,
  source_ref      text,                         -- iCal UID, email message id...
  type            event_type not null,
  subject_id      uuid references subjects(id),
  title           text not null,
  description     text,
  starts_at       timestamptz not null,
  ends_at         timestamptz,
  all_day         boolean not null default false,
  status          event_status not null default 'confirmed',
  last_synced_at  timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, family_id),
  unique (connection_id, source_ref)
);
create index on school_events (family_id, starts_at);

-- One event can apply to several siblings (same school/grade) [DB-21]
create table school_event_students (
  event_id    uuid not null,
  student_id  uuid not null,
  family_id   uuid not null,
  primary key (event_id, student_id),
  foreign key (event_id, family_id) references school_events(id, family_id) on delete cascade,
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade
);
create index on school_event_students (student_id);

-- Topics evaluated by an exam ("temas evaluados")
create table school_event_topics (
  event_id   uuid not null,
  topic_id   uuid not null,
  family_id  uuid not null,
  primary key (event_id, topic_id),
  foreign key (event_id, family_id) references school_events(id, family_id) on delete cascade,
  foreign key (topic_id, family_id) references topics(id, family_id) on delete cascade
);

-- =============================================================================
-- M3 Content ingestion
-- =============================================================================
create table materials (
  id               uuid primary key default gen_random_uuid(),
  family_id        uuid not null,
  student_id       uuid not null,
  subject_id       uuid references subjects(id),
  topic_id         uuid,
  kind             material_kind not null,
  status           material_status not null default 'uploaded',
  title            text,
  extracted_text   text,
  detection        jsonb,       -- {subjectCode, topicTitle, objectives[], confidence, legibility, warnings[]}
  error            text,
  uploaded_by_role app_role not null,
  created_at       timestamptz not null default now(),
  confirmed_at     timestamptz,
  unique (id, family_id),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade,
  foreign key (topic_id, family_id) references topics(id, family_id) on delete set null (topic_id)
);
create index on materials (student_id, created_at desc);

create table material_pages (
  id             uuid primary key default gen_random_uuid(),
  family_id      uuid not null,
  material_id    uuid not null,
  page_number    int not null,
  storage_path   text not null,      -- private bucket "materials/{family_id}/{material_id}/{page}.jpg"
  ocr_text       text,
  legibility     real,               -- 0..1
  unique (material_id, page_number),
  foreign key (material_id, family_id) references materials(id, family_id) on delete cascade
);

create table material_chunks (
  id             uuid primary key default gen_random_uuid(),
  family_id      uuid not null,
  student_id     uuid not null,
  material_id    uuid not null,
  page_number    int,
  content        text not null,
  embedding      extensions.vector(1024),
  objective_ids  uuid[] not null default '{}',
  fts            tsvector generated always as (to_tsvector('spanish', content)) stored,
  created_at     timestamptz not null default now(),
  foreign key (material_id, family_id) references materials(id, family_id) on delete cascade
);
create index on material_chunks (student_id);
create index on material_chunks using gin (fts);
create index on material_chunks using gin (objective_ids);
create index on material_chunks using hnsw (embedding extensions.vector_cosine_ops);

-- =============================================================================
-- M5 Tutoring sessions
-- =============================================================================
create table tutoring_sessions (
  id                uuid primary key default gen_random_uuid(),
  family_id         uuid not null,
  student_id        uuid not null,
  topic_id          uuid not null,
  status            session_status not null default 'active',
  engine_state      jsonb not null default '{}',   -- see specs/backend.md BE-TUT-03
  summary           text,                          -- memory for next session
  started_at        timestamptz not null default now(),
  last_activity_at  timestamptz not null default now(),
  ended_at          timestamptz,
  unique (id, family_id),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade,
  foreign key (topic_id, family_id) references topics(id, family_id) on delete cascade
);
create index on tutoring_sessions (student_id, started_at desc);
-- at most one active session per student and topic
create unique index on tutoring_sessions (student_id, topic_id) where status in ('active', 'paused');

create table session_pillars (
  session_id        uuid not null,
  objective_id      uuid not null,
  family_id         uuid not null,
  position          int not null,
  status            pillar_status not null default 'pending',
  current_step      text not null default 'diagnose',
  approaches_tried  text[] not null default '{}',
  hint_level        smallint not null default 0,
  understood_at     timestamptz,
  primary key (session_id, objective_id),
  foreign key (session_id, family_id) references tutoring_sessions(id, family_id) on delete cascade,
  foreign key (objective_id, family_id) references learning_objectives(id, family_id) on delete cascade
);

create table session_messages (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null,
  session_id      uuid not null,
  seq             int not null,
  role            message_role not null,
  client_turn_id  uuid,                 -- idempotency key from the app
  content         text not null default '',
  input           jsonb,                -- student structured input
  ui_components   jsonb not null default '[]',   -- sanitized, as sent to the app
  llm_content     jsonb,                -- raw Claude content blocks for replay (server only)
  created_at      timestamptz not null default now(),
  unique (session_id, seq),
  foreign key (session_id, family_id) references tutoring_sessions(id, family_id) on delete cascade
);
create unique index on session_messages (session_id, client_turn_id) where client_turn_id is not null;

-- =============================================================================
-- M6 Assessments (questions, keys, answers)
-- =============================================================================
create table questions (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null,
  student_id    uuid not null,
  objective_id  uuid not null,
  origin        question_origin not null,
  type          question_type not null,
  difficulty    smallint not null check (difficulty between 1 and 3),
  body          jsonb not null,       -- client-safe: stem, options, blanks, items. NO answers.
  created_at    timestamptz not null default now(),
  unique (id, family_id),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade,
  foreign key (objective_id, family_id) references learning_objectives(id, family_id) on delete cascade
);
create index on questions (objective_id, difficulty);

-- Answer keys: service_role only (RLS on, no policies) [DB-12]
create table question_keys (
  question_id  uuid primary key,
  family_id    uuid not null,
  answer_key   jsonb not null,
  rubric       jsonb,
  explanation  text,
  foreign key (question_id, family_id) references questions(id, family_id) on delete cascade
);

create table assessments (
  id                  uuid primary key default gen_random_uuid(),
  family_id           uuid not null,
  student_id          uuid not null,
  topic_id            uuid not null,
  event_id            uuid,
  mode                assessment_mode not null,
  status              assessment_status not null default 'in_progress',
  unprepared          boolean not null default false,   -- "sin preparación completa"
  time_limit_seconds  int,
  score               numeric(5,2),                     -- 0..100
  started_at          timestamptz not null default now(),
  submitted_at        timestamptz,
  unique (id, family_id),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade,
  foreign key (topic_id, family_id) references topics(id, family_id) on delete cascade,
  foreign key (event_id, family_id) references school_events(id, family_id) on delete set null (event_id)
);
create index on assessments (student_id, started_at desc);

create table assessment_items (
  assessment_id  uuid not null,
  question_id    uuid not null,
  family_id      uuid not null,
  position       int not null,
  primary key (assessment_id, question_id),
  unique (assessment_id, position),
  foreign key (assessment_id, family_id) references assessments(id, family_id) on delete cascade,
  foreign key (question_id, family_id) references questions(id, family_id) on delete cascade
);

create table answers (
  id             uuid primary key default gen_random_uuid(),
  family_id      uuid not null,
  student_id     uuid not null,
  question_id    uuid not null,
  assessment_id  uuid,
  session_id     uuid,
  response       jsonb not null,        -- {optionIds} | {text} | {blanks} | {order} | {steps} | {photoPath}
  photo_path     text,
  score          numeric(4,3),          -- 0..1, null until graded
  is_correct     boolean,
  feedback       text,
  grading        jsonb,                 -- per-step review, misconception tags
  graded_by      grader_kind,
  answered_at    timestamptz not null default now(),
  graded_at      timestamptz,
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade,
  foreign key (question_id, family_id) references questions(id, family_id) on delete cascade,
  foreign key (assessment_id, family_id) references assessments(id, family_id) on delete cascade,
  foreign key (session_id, family_id) references tutoring_sessions(id, family_id) on delete cascade,
  check (num_nonnulls(assessment_id, session_id) = 1)
);
create index on answers (student_id, answered_at desc);
create unique index on answers (assessment_id, question_id) where assessment_id is not null;

-- =============================================================================
-- M7 Student model and progress
-- =============================================================================
create table mastery (
  student_id        uuid not null,
  objective_id      uuid not null,
  family_id         uuid not null,
  score             numeric(5,2) not null default 0 check (score between 0 and 100),
  status            mastery_status not null default 'not_seen',
  seen_in_session   boolean not null default false,
  assessed          boolean not null default false,
  evidence_count    int not null default 0,
  last_practiced_at timestamptz,
  mastered_at       timestamptz,
  fsrs_card         jsonb,               -- ts-fsrs Card state
  next_review_at    timestamptz,
  updated_at        timestamptz not null default now(),
  primary key (student_id, objective_id),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade,
  foreign key (objective_id, family_id) references learning_objectives(id, family_id) on delete cascade
);
create index on mastery (student_id, next_review_at);

-- History of every change -> "avance" charts
create table mastery_events (
  id            bigint generated always as identity primary key,
  family_id     uuid not null,
  student_id    uuid not null,
  objective_id  uuid not null,
  source        text not null check (source in ('session_check', 'practice', 'mock_exam', 'decay', 'manual')),
  source_id     uuid,
  score_before  numeric(5,2) not null,
  score_after   numeric(5,2) not null,
  status_after  mastery_status not null,
  created_at    timestamptz not null default now(),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade,
  foreign key (objective_id, family_id) references learning_objectives(id, family_id) on delete cascade
);
create index on mastery_events (student_id, objective_id, created_at);

create table misconceptions (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null,
  student_id    uuid not null,
  subject_id    uuid not null references subjects(id),
  objective_id  uuid,
  tag           text not null,          -- stable slug, e.g. "confuses-numerator-denominator"
  description   text not null,          -- human text in Spanish
  occurrences   int not null default 1,
  last_seen_at  timestamptz not null default now(),
  resolved_at   timestamptz,
  unique (student_id, tag),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade,
  foreign key (objective_id, family_id) references learning_objectives(id, family_id) on delete set null (objective_id)
);

create table achievements (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null,
  student_id    uuid not null,
  kind          text not null check (kind in ('objective_mastered', 'topic_mastered', 'hard_topic_overcome', 'weekly_goal')),
  objective_id  uuid,
  topic_id      uuid,
  earned_at     timestamptz not null default now(),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade
);

-- Coverage per subject: seen / assessed / mastered [DB-22]
create view subject_coverage with (security_invoker = true) as
select t.family_id, t.student_id, t.subject_id,
       count(lo.id)                                              as objectives_total,
       count(lo.id) filter (where m.seen_in_session)             as objectives_seen,
       count(lo.id) filter (where m.assessed)                    as objectives_assessed,
       count(lo.id) filter (where m.status = 'mastered')          as objectives_mastered,
       count(lo.id) filter (where m.status = 'needs_reinforcement') as objectives_to_reinforce
from topics t
join learning_objectives lo on lo.topic_id = t.id
left join mastery m on m.objective_id = lo.id and m.student_id = t.student_id
group by t.family_id, t.student_id, t.subject_id;

-- =============================================================================
-- M8 Study planner
-- =============================================================================
create table study_availability (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null,
  student_id  uuid not null,
  weekday     smallint not null check (weekday between 0 and 6),   -- 0 = Sunday
  start_time  time not null,
  end_time    time not null,
  check (end_time > start_time),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade
);

create table study_plans (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null,
  student_id    uuid not null,
  week_start    date not null,           -- Monday, family timezone
  status        plan_status not null default 'proposed',
  rationale     text,
  generated_at  timestamptz not null default now(),
  approved_by   uuid references profiles(id),
  approved_at   timestamptz,
  unique (id, family_id),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade
);
create unique index on study_plans (student_id, week_start) where status <> 'superseded';

create table study_tasks (
  id                uuid primary key default gen_random_uuid(),
  family_id         uuid not null,
  plan_id           uuid not null,
  student_id        uuid not null,
  kind              task_kind not null,
  topic_id          uuid,
  objective_id      uuid,
  event_id          uuid,
  scheduled_for     timestamptz not null,
  duration_minutes  smallint not null,
  status            task_status not null default 'pending',
  session_id        uuid,
  assessment_id     uuid,
  completed_at      timestamptz,
  foreign key (plan_id, family_id) references study_plans(id, family_id) on delete cascade,
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade,
  foreign key (topic_id, family_id) references topics(id, family_id) on delete cascade,
  foreign key (event_id, family_id) references school_events(id, family_id) on delete set null (event_id)
);
create index on study_tasks (student_id, scheduled_for);

-- =============================================================================
-- M9 Email (Phase 2) - store extracted facts only, never full bodies [DB-32]
-- =============================================================================
create table email_connections (
  id               uuid primary key default gen_random_uuid(),
  family_id        uuid not null references families(id) on delete cascade,
  provider         email_provider not null,
  inbound_address  text unique,           -- forwarding provider: family-xxxx@in.tutoria.app
  allowed_senders  text[] not null default '{}',
  status           connection_status not null default 'active',
  last_synced_at   timestamptz,
  created_by       uuid not null references profiles(id),
  created_at       timestamptz not null default now()
);

create table processed_emails (
  id                   uuid primary key default gen_random_uuid(),
  family_id            uuid not null references families(id) on delete cascade,
  connection_id        uuid not null references email_connections(id) on delete cascade,
  provider_message_id  text not null,
  subject              text not null,
  sender               text not null,
  received_at          timestamptz not null,
  category             text not null check (category in ('exam', 'assignment', 'notice', 'event', 'payment', 'other')),
  summary              text,
  extracted            jsonb,
  event_id             uuid references school_events(id) on delete set null,
  status               text not null default 'pending_confirmation'
                       check (status in ('pending_confirmation', 'applied', 'ignored')),
  created_at           timestamptz not null default now(),
  unique (connection_id, provider_message_id)
);

-- Secrets for any connection (OAuth tokens, private iCal URLs). service_role only.
create table integration_secrets (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references families(id) on delete cascade,
  owner_table     text not null check (owner_table in ('calendar_connections', 'email_connections')),
  owner_id        uuid not null,
  ciphertext      bytea not null,         -- AES-256-GCM with TOKEN_ENCRYPTION_KEY
  key_version     smallint not null default 1,
  created_at      timestamptz not null default now(),
  unique (owner_table, owner_id)
);

-- =============================================================================
-- M10 Notifications
-- =============================================================================
create table notification_preferences (
  id                    uuid primary key default gen_random_uuid(),
  family_id             uuid not null references families(id) on delete cascade,
  recipient_profile_id  uuid references profiles(id) on delete cascade,
  recipient_student_id  uuid,
  type                  text not null,   -- daily_session, exam_upcoming, plan_updated, new_notice, achievement, weekly_summary, safety
  channel               notification_channel not null,
  enabled               boolean not null default true,
  foreign key (recipient_student_id, family_id) references students(id, family_id) on delete cascade,
  check (num_nonnulls(recipient_profile_id, recipient_student_id) = 1),
  unique nulls not distinct (recipient_profile_id, recipient_student_id, type, channel)
);

create table notifications (
  id                    uuid primary key default gen_random_uuid(),
  family_id             uuid not null references families(id) on delete cascade,
  recipient_profile_id  uuid references profiles(id) on delete cascade,
  recipient_student_id  uuid,
  channel               notification_channel not null,
  type                  text not null,
  title                 text not null,
  body                  text not null,
  data                  jsonb not null default '{}',     -- deep link
  dedupe_key            text unique,
  scheduled_for         timestamptz not null,
  status                notification_status not null default 'scheduled',
  sent_at               timestamptz,
  error                 text,
  created_at            timestamptz not null default now(),
  foreign key (recipient_student_id, family_id) references students(id, family_id) on delete cascade,
  check (num_nonnulls(recipient_profile_id, recipient_student_id) = 1)
);
create index on notifications (status, scheduled_for);

-- =============================================================================
-- Safety, M12 admin/costs, audit, privacy requests
-- =============================================================================
create table safety_alerts (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null,
  student_id   uuid not null,
  session_id   uuid,
  message_id   uuid references session_messages(id) on delete set null,
  category     text not null,           -- distress, self_harm, abuse, bullying, inappropriate_content, personal_data
  severity     safety_severity not null,
  excerpt      text not null,
  status       safety_status not null default 'open',
  notified_at  timestamptz,
  reviewed_by  uuid references profiles(id),
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now(),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade
);

create table ai_usage (
  id                  bigint generated always as identity primary key,
  family_id           uuid references families(id) on delete set null,
  student_id          uuid,
  feature             text not null,     -- tutor_turn, extract, classify, grade, plan, summarize, embed, safety
  model               text not null,
  input_tokens        int not null default 0,
  output_tokens       int not null default 0,
  cache_read_tokens   int not null default 0,
  cache_write_tokens  int not null default 0,
  cost_usd            numeric(12,6) not null default 0,
  request_id          text,
  created_at          timestamptz not null default now()
);
create index on ai_usage (family_id, created_at);

create view family_ai_spend_month with (security_invoker = true) as
select family_id, date_trunc('month', created_at) as month, sum(cost_usd) as cost_usd, count(*) as calls
from ai_usage group by 1, 2;

-- Append-only audit of access to minors' data, incl. support staff [DB-33]
create table audit_log (
  id           bigint generated always as identity primary key,
  actor_id     uuid,                    -- profile id or student id
  actor_role   app_role,
  family_id    uuid,
  action       text not null,           -- read.conversation, export.student, delete.student, admin.view_family...
  entity_type  text not null,
  entity_id    uuid,
  metadata     jsonb not null default '{}',
  ip_address   inet,
  created_at   timestamptz not null default now()
);
create index on audit_log (family_id, created_at desc);

create table data_requests (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null references families(id) on delete cascade,
  student_id    uuid,
  kind          data_request_kind not null,
  status        data_request_status not null default 'pending',
  requested_by  uuid not null references profiles(id),
  result_path   text,
  error         text,
  created_at    timestamptz not null default now(),
  completed_at  timestamptz
  -- no FK on student_id: the row must survive the student's deletion
);

create table app_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);
insert into app_settings (key, value) values
  ('mastery', '{"masteredThreshold": 80, "requiredAssessments": 2, "minDaysBetween": 2, "demoteBelow": 60}'),
  ('tutor',   '{"maxApproachesPerPillar": 3, "sessionMinutes": {"primary": 15, "secondary": 25, "advanced": 30}}'),
  ('notifications', '{"defaultMaxPerDay": 3}');

-- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['families','profiles','students','topics','school_events'] loop
    execute format('create trigger %I_touch before update on %I for each row execute function app.touch_updated_at()', t, t);
  end loop;
end $$;

-- audit_log and consents are append-only for everyone except service_role maintenance
create or replace function app.forbid_mutation() returns trigger language plpgsql as $$
begin raise exception '% is append-only', tg_table_name; end $$;
create trigger consents_append_only before update on consents for each row execute function app.forbid_mutation();
create trigger audit_append_only    before update or delete on audit_log for each row execute function app.forbid_mutation();

-- =============================================================================
-- Row Level Security [DB-01..DB-05]
-- =============================================================================
-- Pattern A  family-level tables: guardians read/write their family; students read only.
-- Pattern B  student-owned tables: guardians read/write all students in family;
--            a student reads/writes only rows with its own student_id.
-- Pattern C  service-only: RLS on, no policy (question_keys, integration_secrets,
--            ai_usage, audit_log, data_requests writes).
-- Pattern D  global catalog: any authenticated user reads; writes service_role only.

create or replace procedure app.apply_family_policies(tbl regclass, student_col text default null, student_can_write boolean default false)
language plpgsql as $$
begin
  execute format('alter table %s enable row level security', tbl);
  execute format('alter table %s force row level security', tbl);
  execute format($p$create policy guardian_all on %s for all to authenticated
                   using (app.is_guardian() and family_id = app.current_family_id())
                   with check (app.is_guardian() and family_id = app.current_family_id())$p$, tbl);
  if student_col is null then
    execute format($p$create policy student_read on %s for select to authenticated
                     using (app.is_student() and family_id = app.current_family_id())$p$, tbl);
  elsif student_can_write then
    execute format($p$create policy student_all on %s for all to authenticated
                     using (app.is_student() and family_id = app.current_family_id() and %I = app.current_student_id())
                     with check (app.is_student() and family_id = app.current_family_id() and %I = app.current_student_id())$p$,
                   tbl, student_col, student_col);
  else
    execute format($p$create policy student_read on %s for select to authenticated
                     using (app.is_student() and family_id = app.current_family_id() and %I = app.current_student_id())$p$,
                   tbl, student_col);
  end if;
end $$;

-- families: keyed by id, not family_id
alter table families enable row level security;
alter table families force row level security;
create policy guardian_rw on families for all to authenticated
  using (app.is_guardian() and id = app.current_family_id())
  with check (app.is_guardian() and id = app.current_family_id());
create policy student_read on families for select to authenticated
  using (app.is_student() and id = app.current_family_id());

-- students: keyed by id for the student role
alter table students enable row level security;
alter table students force row level security;
create policy guardian_all on students for all to authenticated
  using (app.is_guardian() and family_id = app.current_family_id())
  with check (app.is_guardian() and family_id = app.current_family_id());
create policy student_self on students for select to authenticated
  using (app.is_student() and id = app.current_student_id());

-- profiles: guardians see the adults of their family; students see nothing
alter table profiles enable row level security;
alter table profiles force row level security;
create policy guardian_family on profiles for select to authenticated
  using (app.is_guardian() and family_id = app.current_family_id());
create policy guardian_self_update on profiles for update to authenticated
  using (app.is_guardian() and auth_user_id = (app.claims()->>'sub')::uuid)
  with check (app.is_guardian() and family_id = app.current_family_id());

-- Guardian-only tables (students get no access at all)
do $$
declare t text;
begin
  foreach t in array array['consents','devices','calendar_connections','email_connections','processed_emails','safety_alerts'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format($p$create policy guardian_all on %I for all to authenticated
                     using (app.is_guardian() and family_id = app.current_family_id())
                     with check (app.is_guardian() and family_id = app.current_family_id())$p$, t);
  end loop;
end $$;

-- Pattern A
call app.apply_family_policies('school_terms');
call app.apply_family_policies('school_events');

-- Pattern B, student read-only
call app.apply_family_policies('student_subjects', 'student_id');
call app.apply_family_policies('topics', 'student_id');
call app.apply_family_policies('school_event_students', 'student_id');
call app.apply_family_policies('mastery', 'student_id');
call app.apply_family_policies('mastery_events', 'student_id');
call app.apply_family_policies('misconceptions', 'student_id');
call app.apply_family_policies('achievements', 'student_id');
call app.apply_family_policies('study_availability', 'student_id');
call app.apply_family_policies('study_plans', 'student_id');
call app.apply_family_policies('questions', 'student_id');

-- Pattern B, student read/write (their own activity)
call app.apply_family_policies('materials', 'student_id', true);
call app.apply_family_policies('material_chunks', 'student_id', true);
call app.apply_family_policies('tutoring_sessions', 'student_id', true);
call app.apply_family_policies('assessments', 'student_id', true);
call app.apply_family_policies('answers', 'student_id', true);
call app.apply_family_policies('study_tasks', 'student_id', true);

-- Child tables without student_id: inherit through the parent
alter table learning_objectives enable row level security;
alter table learning_objectives force row level security;
create policy guardian_all on learning_objectives for all to authenticated
  using (app.is_guardian() and family_id = app.current_family_id())
  with check (app.is_guardian() and family_id = app.current_family_id());
create policy student_read on learning_objectives for select to authenticated
  using (app.is_student() and exists (select 1 from topics t where t.id = topic_id and t.student_id = app.current_student_id()));

alter table school_event_topics enable row level security;
alter table school_event_topics force row level security;
create policy guardian_all on school_event_topics for all to authenticated
  using (app.is_guardian() and family_id = app.current_family_id())
  with check (app.is_guardian() and family_id = app.current_family_id());
create policy student_read on school_event_topics for select to authenticated
  using (app.is_student() and exists (select 1 from topics t where t.id = topic_id and t.student_id = app.current_student_id()));

do $$
declare r record;
begin
  for r in select * from (values
      ('material_pages', 'materials', 'material_id'),
      ('session_pillars', 'tutoring_sessions', 'session_id'),
      ('session_messages', 'tutoring_sessions', 'session_id'),
      ('assessment_items', 'assessments', 'assessment_id')) as v(child, parent, fk)
  loop
    execute format('alter table %I enable row level security', r.child);
    execute format('alter table %I force row level security', r.child);
    execute format($p$create policy guardian_all on %I for all to authenticated
                     using (app.is_guardian() and family_id = app.current_family_id())
                     with check (app.is_guardian() and family_id = app.current_family_id())$p$, r.child);
    execute format($p$create policy student_all on %I for all to authenticated
                     using (app.is_student() and exists (select 1 from %I p where p.id = %I and p.student_id = app.current_student_id()))
                     with check (app.is_student() and exists (select 1 from %I p where p.id = %I and p.student_id = app.current_student_id()))$p$,
                   r.child, r.parent, r.fk, r.parent, r.fk);
  end loop;
end $$;

-- Notifications: guardians see family; students see their own
alter table notifications enable row level security;
alter table notifications force row level security;
create policy guardian_all on notifications for all to authenticated
  using (app.is_guardian() and family_id = app.current_family_id())
  with check (app.is_guardian() and family_id = app.current_family_id());
create policy student_read on notifications for select to authenticated
  using (app.is_student() and recipient_student_id = app.current_student_id());

alter table notification_preferences enable row level security;
alter table notification_preferences force row level security;
create policy guardian_all on notification_preferences for all to authenticated
  using (app.is_guardian() and family_id = app.current_family_id())
  with check (app.is_guardian() and family_id = app.current_family_id());

alter table push_tokens enable row level security;
alter table push_tokens force row level security;
create policy guardian_all on push_tokens for all to authenticated
  using (app.is_guardian() and family_id = app.current_family_id())
  with check (app.is_guardian() and family_id = app.current_family_id());
create policy student_own on push_tokens for all to authenticated
  using (app.is_student() and student_id = app.current_student_id())
  with check (app.is_student() and student_id = app.current_student_id() and family_id = app.current_family_id());

-- Guardians may read their family's audit trail and data requests (transparency)
alter table audit_log enable row level security;
alter table audit_log force row level security;
create policy guardian_read on audit_log for select to authenticated
  using (app.is_guardian() and family_id = app.current_family_id());

alter table data_requests enable row level security;
alter table data_requests force row level security;
create policy guardian_read on data_requests for select to authenticated
  using (app.is_guardian() and family_id = app.current_family_id());

-- Pattern C: service only
alter table question_keys enable row level security;
alter table question_keys force row level security;
alter table integration_secrets enable row level security;
alter table integration_secrets force row level security;
alter table ai_usage enable row level security;
alter table ai_usage force row level security;
alter table app_settings enable row level security;
create policy read_all on app_settings for select to authenticated using (true);

-- Pattern D: global catalog
do $$
declare t text;
begin
  foreach t in array array['subjects','schools','template_topics','template_objectives'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy read_all on %I for select to authenticated using (true)', t);
  end loop;
end $$;

-- Grants: authenticated gets table privileges; RLS decides rows.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on question_keys, integration_secrets from authenticated, anon;
revoke insert, update, delete on audit_log, ai_usage, data_requests, app_settings,
       subjects, schools, template_topics, template_objectives from authenticated;
revoke all on all tables in schema public from anon;
grant usage, select on all sequences in schema public to authenticated;
