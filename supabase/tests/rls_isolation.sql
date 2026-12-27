-- RLS isolation test [DB-02] [DB-03] [DB-05]. Run: pnpm db:test  (psql -v ON_ERROR_STOP=1 -f this file)
-- Wrapped in a transaction and rolled back; safe on a local/dev database.
--
-- How it works
--   1. Fixtures: family A (guardian Ana, students Sofía and Mateo) and family B
--      (guardian Beto, student Lucía) with at least one row per student (or per
--      family) in EVERY table in public.
--   2. pg_temp.expect lists every table in public with the access it should give
--      to a guardian and to a student (specs/database.md §4). A table that is
--      missing from this list fails the test: adding a table means adding its
--      fixtures and its expectation here.
--   3. Generic checks walk pg_temp.expect for each actor (guardian A, student
--      Sofía, no claims, admin claims without family): exact visible row counts,
--      no rows of another family or sibling, inserts of another family's/sibling's
--      row rejected, updates/deletes of invisible rows affect nothing, moving a
--      row to another family rejected.
--   4. Explicit cases for the student write tables, including references to a
--      sibling's rows (a session on a sibling's topic, an answer inside a
--      sibling's assessment...), and for the views.
--
-- Row-id scheme: pg_temp.id(<table code>, <owner code>) = 'TTOO0000-0000-0000-0000-000000000000'
--   owner codes: a1 Sofía, a2 Mateo (family A), b1 Lucía (family B), a0/b0 family-level rows.
begin;

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'ASSERTION FAILED: %', msg; end if; end $$;

create function pg_temp.id(tbl_code text, owner_code text) returns uuid language sql immutable as $$
  select (tbl_code || owner_code || '0000-0000-0000-0000-000000000000')::uuid
$$;

-- Runs a statement that must be rejected (RLS violation or missing privilege = 42501).
-- extra_ok lists other SQLSTATEs that also count as rejected (e.g. 23503: a composite FK
-- [DB-03] stopped a row from pointing at another family; P0001: an append-only trigger).
create function pg_temp.expect_denied(stmt text, msg text, extra_ok text[] default '{}') returns void
language plpgsql as $$
begin
  begin
    execute stmt;
  exception
    when insufficient_privilege then return;
    when others then
      if sqlstate = any (extra_ok) then return; end if;
      raise exception 'ASSERTION FAILED: % (expected 42501, got %: %)', msg, sqlstate, sqlerrm;
  end;
  raise exception 'ASSERTION FAILED: % (statement was accepted)', msg;
end $$;

-- Runs a statement and returns the affected row count; a privilege error counts as 0.
create function pg_temp.affected(stmt text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
exception when insufficient_privilege then return 0;
end $$;

-- ---------- fixtures (as superuser / service role) ----------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b@example.com'),
  ('00000000-0000-0000-0000-0000000000c9', 'c@example.com');  -- onboarding case (no family yet)
insert into families (id, name) values
  ('0000000a-0000-0000-0000-000000000000', 'Familia A'),
  ('0000000b-0000-0000-0000-000000000000', 'Familia B');
insert into profiles (id, auth_user_id, family_id, role, display_name, email, is_family_owner) values
  ('000000a1-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', '0000000a-0000-0000-0000-000000000000', 'guardian', 'Ana', 'a@example.com', true),
  ('000000b1-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b1', '0000000b-0000-0000-0000-000000000000', 'guardian', 'Beto', 'b@example.com', true);
insert into students (id, family_id, display_name, birth_date, grade, level) values
  ('5a100000-0000-0000-0000-000000000000', '0000000a-0000-0000-0000-000000000000', 'Sofía', '2016-03-01', 4, 'primary'),
  ('5a200000-0000-0000-0000-000000000000', '0000000a-0000-0000-0000-000000000000', 'Mateo', '2013-05-01', 7, 'secondary'),
  ('5b100000-0000-0000-0000-000000000000', '0000000b-0000-0000-0000-000000000000', 'Lucía', '2015-01-01', 5, 'primary');
insert into subjects (id, code, name_es, name_en) values
  ('50b00000-0000-0000-0000-000000000000', 'rls_test_math', 'Matemáticas', 'Math');
insert into schools (id, name) values (pg_temp.id('e0', '00'), 'Escuela');
insert into template_topics (id, subject_id, grade, title) values
  (pg_temp.id('e1', '00'), '50b00000-0000-0000-0000-000000000000', 4, 'Fracciones');
insert into template_objectives (id, template_topic_id, title) values
  (pg_temp.id('e2', '00'), pg_temp.id('e1', '00'), 'Qué es una fracción');

-- Family-level rows (code a0 / b0)
do $$
declare f record;
begin
  for f in select * from (values
      ('a0', '0000000a-0000-0000-0000-000000000000'::uuid, '000000a1-0000-0000-0000-000000000000'::uuid),
      ('b0', '0000000b-0000-0000-0000-000000000000'::uuid, '000000b1-0000-0000-0000-000000000000'::uuid)) v(c, fam, guardian)
  loop
    insert into school_terms (id, family_id, name, starts_on, ends_on)
      values (pg_temp.id('71', f.c), f.fam, 'I Trimestre', '2027-02-01', '2027-05-31');
    insert into calendar_connections (id, family_id, provider, label, created_by)
      values (pg_temp.id('72', f.c), f.fam, 'manual', 'Calendario', f.guardian);
    insert into school_events (id, family_id, connection_id, source, type, subject_id, title, starts_at)
      values (pg_temp.id('70', f.c), f.fam, pg_temp.id('72', f.c), 'manual', 'exam',
              '50b00000-0000-0000-0000-000000000000', 'Examen', '2027-03-10 14:00+00');
    insert into consents (id, family_id, consent_type, document_version, granted, granted_by)
      values (pg_temp.id('80', f.c), f.fam, 'terms', 'v1', true, f.guardian);
    insert into devices (id, family_id, paired_by, name, platform, refresh_token_hash)
      values (pg_temp.id('81', f.c), f.fam, f.guardian, 'Tablet', 'ios', 'hash');
    insert into push_tokens (id, family_id, profile_id, device_id, expo_token, platform)
      values (pg_temp.id('83', f.c), f.fam, f.guardian, pg_temp.id('81', f.c), 'tok-guardian-' || f.c, 'ios');
    insert into email_connections (id, family_id, provider, created_by)
      values (pg_temp.id('90', f.c), f.fam, 'forwarding', f.guardian);
    insert into processed_emails (id, family_id, connection_id, provider_message_id, subject, sender, received_at, category)
      values (pg_temp.id('91', f.c), f.fam, pg_temp.id('90', f.c), 'msg-1', 'Aviso', 'escuela@example.com', now(), 'notice');
    insert into integration_secrets (id, family_id, owner_table, owner_id, ciphertext)
      values (pg_temp.id('92', f.c), f.fam, 'calendar_connections', pg_temp.id('72', f.c), '\x00');
    insert into notification_preferences (id, family_id, recipient_profile_id, type, channel)
      values (pg_temp.id('c2', f.c), f.fam, f.guardian, 'exam_upcoming', 'push');
    insert into notifications (id, family_id, recipient_profile_id, channel, type, title, body, scheduled_for)
      values (pg_temp.id('c3', f.c), f.fam, f.guardian, 'push', 'exam_upcoming', 't', 'b', now());
    -- BE-CAL-04 import preview (guardian-only)
    insert into calendar_imports (id, family_id, format, label, created_by)
      values (pg_temp.id('73', f.c), f.fam, 'csv', 'CSV', f.guardian);
    insert into ai_usage (family_id, feature, model) values (f.fam, 'tutor_turn', 'fixture');
    insert into audit_log (actor_id, actor_role, family_id, action, entity_type)
      values (f.guardian, 'guardian', f.fam, 'read.conversation', 'tutoring_session');
    insert into data_requests (id, family_id, kind, requested_by)
      values (pg_temp.id('d1', f.c), f.fam, 'export', f.guardian);
    -- Calendar-import upload: family-level, guardian only (no student).
    insert into uploads (id, family_id, purpose, content_type, size_bytes, storage_path, created_by_role, expires_at)
      values (pg_temp.id('24', f.c), f.fam, 'calendar_import', 'text/csv', 100,
              'imports/' || f.fam || '/' || pg_temp.id('24', f.c) || '.csv', 'guardian', now() + interval '1 day');
    -- DB-13 guardian PIN lockout on the family's device
    insert into pin_attempts (id, family_id, device_id, subject_kind, subject_id, failed_count)
      values (pg_temp.id('85', f.c), f.fam, pg_temp.id('81', f.c), 'guardian', f.guardian, 1);
    -- DB-23 rate-limit window (hashed key, no family data) and a guardian idempotency entry
    insert into api_rate_limits (key_hash, count, reset_at)
      values (encode(sha256(convert_to('general:user:' || f.c, 'utf8')), 'hex'), 3, now() + interval '1 minute');
    insert into api_idempotency_keys (key_hash, family_id, fingerprint, expires_at)
      values (encode(sha256(convert_to('idem-' || f.c, 'utf8')), 'hex'), f.fam, 'fp', now() + interval '5 minutes');
  end loop;
end $$;

-- Student-owned rows (code a1 Sofía, a2 Mateo, b1 Lucía). Every student gets one row per
-- table, so a sibling's row always exists for the isolation checks.
do $$
declare s record;
begin
  for s in select * from (values
      ('a1', 'a0', '0000000a-0000-0000-0000-000000000000'::uuid, '5a100000-0000-0000-0000-000000000000'::uuid, 4),
      ('a2', 'a0', '0000000a-0000-0000-0000-000000000000'::uuid, '5a200000-0000-0000-0000-000000000000'::uuid, 7),
      ('b1', 'b0', '0000000b-0000-0000-0000-000000000000'::uuid, '5b100000-0000-0000-0000-000000000000'::uuid, 5)) v(c, fc, fam, stu, grade)
  loop
    insert into student_subjects (student_id, family_id, subject_id, school_year)
      values (s.stu, s.fam, '50b00000-0000-0000-0000-000000000000', 2027);
    insert into topics (id, family_id, student_id, subject_id, title, grade, source)
      values (pg_temp.id('10', s.c), s.fam, s.stu, '50b00000-0000-0000-0000-000000000000', 'Tema', s.grade, 'material');
    insert into learning_objectives (id, family_id, topic_id, title)
      values (pg_temp.id('11', s.c), s.fam, pg_temp.id('10', s.c), 'Objetivo');
    insert into school_event_students (event_id, student_id, family_id)
      values (pg_temp.id('70', s.fc), s.stu, s.fam);
    insert into school_event_topics (event_id, topic_id, family_id)
      values (pg_temp.id('70', s.fc), pg_temp.id('10', s.c), s.fam);
    insert into materials (id, family_id, student_id, topic_id, kind, uploaded_by_role)
      values (pg_temp.id('20', s.c), s.fam, s.stu, pg_temp.id('10', s.c), 'photo', 'guardian');
    insert into material_pages (id, family_id, material_id, page_number, storage_path)
      values (pg_temp.id('21', s.c), s.fam, pg_temp.id('20', s.c), 1, 'materials/x/1.jpg');
    insert into material_chunks (id, family_id, student_id, material_id, content)
      values (pg_temp.id('22', s.c), s.fam, s.stu, pg_temp.id('20', s.c), 'contenido');
    insert into uploads (id, family_id, student_id, purpose, status, content_type, size_bytes, storage_path,
                         created_by_role, material_id, page_number, expires_at, attached_at)
      values (pg_temp.id('23', s.c), s.fam, s.stu, 'material', 'attached', 'image/jpeg', 1000,
              'materials/' || s.fam || '/uploads/' || pg_temp.id('23', s.c) || '.jpg', 'guardian',
              pg_temp.id('20', s.c), 1, now() + interval '1 day', now());
    insert into tutoring_sessions (id, family_id, student_id, topic_id)
      values (pg_temp.id('30', s.c), s.fam, s.stu, pg_temp.id('10', s.c));
    insert into session_pillars (session_id, objective_id, family_id, position)
      values (pg_temp.id('30', s.c), pg_temp.id('11', s.c), s.fam, 0);
    insert into session_messages (id, family_id, session_id, seq, role)
      values (pg_temp.id('31', s.c), s.fam, pg_temp.id('30', s.c), 1, 'tutor');
    -- DB-19 a student message of a committed turn (llm_content set by commitTurn)
    insert into session_messages (id, family_id, session_id, seq, role, content, llm_content)
      values (pg_temp.id('32', s.c), s.fam, pg_temp.id('30', s.c), 2, 'student', 'hola', '[]');
    insert into questions (id, family_id, student_id, objective_id, origin, type, difficulty, body)
      values (pg_temp.id('40', s.c), s.fam, s.stu, pg_temp.id('11', s.c), 'bank', 'single_choice', 1, '{"stem":"1/2 es..."}');
    insert into question_keys (question_id, family_id, answer_key)
      values (pg_temp.id('40', s.c), s.fam, '{"optionIds":["a"]}');
    insert into assessments (id, family_id, student_id, topic_id, mode)
      values (pg_temp.id('41', s.c), s.fam, s.stu, pg_temp.id('10', s.c), 'practice');
    insert into assessment_items (assessment_id, question_id, family_id, position)
      values (pg_temp.id('41', s.c), pg_temp.id('40', s.c), s.fam, 1);
    insert into answers (id, family_id, student_id, question_id, assessment_id, response)
      values (pg_temp.id('42', s.c), s.fam, s.stu, pg_temp.id('40', s.c), pg_temp.id('41', s.c), '{"optionIds":["a"]}');
    insert into mastery (student_id, objective_id, family_id)
      values (s.stu, pg_temp.id('11', s.c), s.fam);
    insert into mastery_events (family_id, student_id, objective_id, source, score_before, score_after, status_after)
      values (s.fam, s.stu, pg_temp.id('11', s.c), 'practice', 0, 10, 'in_progress');
    insert into misconceptions (id, family_id, student_id, subject_id, objective_id, tag, description)
      values (pg_temp.id('60', s.c), s.fam, s.stu, '50b00000-0000-0000-0000-000000000000', pg_temp.id('11', s.c), 'tag', 'desc');
    insert into achievements (id, family_id, student_id, kind)
      values (pg_temp.id('61', s.c), s.fam, s.stu, 'weekly_goal');
    insert into study_availability (id, family_id, student_id, weekday, start_time, end_time)
      values (pg_temp.id('52', s.c), s.fam, s.stu, 1, '16:00', '17:00');
    insert into study_plans (id, family_id, student_id, week_start)
      values (pg_temp.id('50', s.c), s.fam, s.stu, '2027-02-01');
    insert into study_tasks (id, family_id, plan_id, student_id, kind, topic_id, objective_id, scheduled_for, duration_minutes)
      values (pg_temp.id('51', s.c), s.fam, pg_temp.id('50', s.c), s.stu, 'lesson', pg_temp.id('10', s.c),
              pg_temp.id('11', s.c), '2027-02-02 22:00+00', 20);
    insert into push_tokens (id, family_id, student_id, expo_token, platform)
      values (pg_temp.id('82', s.c), s.fam, s.stu, 'tok-student-' || s.c, 'ios');
    insert into consents (id, family_id, student_id, consent_type, document_version, granted, granted_by)
      values (pg_temp.id('84', s.c), s.fam, s.stu, 'minor_profile', 'v1', true,
              (select id from profiles where family_id = s.fam));
    insert into notification_preferences (id, family_id, recipient_student_id, type, channel)
      values (pg_temp.id('c0', s.c), s.fam, s.stu, 'daily_session', 'push');
    insert into notifications (id, family_id, recipient_student_id, channel, type, title, body, scheduled_for)
      values (pg_temp.id('c1', s.c), s.fam, s.stu, 'push', 'daily_session', 't', 'b', now());
    insert into safety_alerts (id, family_id, student_id, session_id, message_id, category, severity, excerpt)
      values (pg_temp.id('d0', s.c), s.fam, s.stu, pg_temp.id('30', s.c), pg_temp.id('31', s.c), 'distress', 'low', 'x');
    -- DB-13 student PIN lockout and DB-14 student refresh token on the family's device
    insert into pin_attempts (id, family_id, device_id, subject_kind, subject_id, failed_count)
      values (pg_temp.id('85', s.c), s.fam, pg_temp.id('81', s.fc), 'student', s.stu, 2);
    insert into student_refresh_tokens (id, family_id, device_id, student_id, token_hash, expires_at)
      values (pg_temp.id('86', s.c), s.fam, pg_temp.id('81', s.fc), s.stu, 'hash-' || s.c, now() + interval '30 days');
    -- DB-23 stored Idempotency-Key response of a student request
    insert into api_idempotency_keys (key_hash, family_id, student_id, fingerprint, status, body, content_type, expires_at)
      values (encode(sha256(convert_to('idem-' || s.c, 'utf8')), 'hex'), s.fam, s.stu, 'fp', 201, '{}',
              'application/json', now() + interval '1 day');
  end loop;
end $$;

-- ---------- expectations: every table in public [DB-05] ----------
-- guardian_mode / student_mode:
--   family  every row of the caller's family      own   only the student's rows (owner_expr)
--   global  every row (catalog)                   none  no rows (RLS hides them)
--   denied  no table privilege at all (42501 on select)
-- student_writes: the student may insert/update/delete its own rows (specs/database.md §4).
create temp table expect (
  tbl            text primary key,
  fam_expr       text,          -- expression giving the row's family (null = global table)
  guardian_mode  text not null,
  student_mode   text not null,
  owner_expr     text,          -- expression giving the owning student (student_mode = own)
  student_writes boolean not null default false,
  n_total bigint, n_a bigint, n_b bigint, n_sofia bigint,
  sample_a jsonb,               -- a family A row, Sofía's when the table is student-owned
  sample_b jsonb,               -- a family B row
  sample_sibling jsonb          -- Mateo's row (student-owned tables)
);
insert into expect (tbl, fam_expr, guardian_mode, student_mode, owner_expr, student_writes) values
  ('families',                 'id',        'family', 'family', null, false),
  ('profiles',                 'family_id', 'family', 'none',   null, false),
  ('students',                 'family_id', 'family', 'own',    'id', false),
  ('consents',                 'family_id', 'family', 'none',   null, false),
  ('devices',                  'family_id', 'family', 'none',   null, false),
  ('pin_attempts',             'family_id', 'denied', 'denied', null, false),  -- DB-13 service-only
  ('student_refresh_tokens',   'family_id', 'denied', 'denied', null, false),  -- DB-14 service-only
  ('api_rate_limits',          null,        'denied', 'denied', null, false),  -- DB-23 service-only, no family data
  ('api_idempotency_keys',     'family_id', 'denied', 'denied', null, false),  -- DB-23 service-only
  ('push_tokens',              'family_id', 'family', 'own',    'student_id', true),
  ('subjects',                 null,        'global', 'global', null, false),
  ('schools',                  null,        'global', 'global', null, false),
  ('template_topics',          null,        'global', 'global', null, false),
  ('template_objectives',      null,        'global', 'global', null, false),
  ('app_settings',             null,        'global', 'global', null, false),
  ('student_subjects',         'family_id', 'family', 'own',    'student_id', false),
  ('topics',                   'family_id', 'family', 'own',    'student_id', false),
  ('learning_objectives',      'family_id', 'family', 'own',    '(select t.student_id from topics t where t.id = topic_id)', false),
  ('school_terms',             'family_id', 'family', 'family', null, false),
  ('calendar_connections',     'family_id', 'family', 'none',   null, false),
  ('calendar_imports',         'family_id', 'family', 'none',   null, false),
  ('school_events',            'family_id', 'family', 'family', null, false),
  ('school_event_students',    'family_id', 'family', 'own',    'student_id', false),
  ('school_event_topics',      'family_id', 'family', 'own',    '(select t.student_id from topics t where t.id = topic_id)', false),
  ('materials',                'family_id', 'family', 'own',    'student_id', true),
  ('material_pages',           'family_id', 'family', 'own',    '(select m.student_id from materials m where m.id = material_id)', true),
  ('material_chunks',          'family_id', 'family', 'own',    'student_id', true),
  ('uploads',                  'family_id', 'family', 'own',    'student_id', true),
  ('tutoring_sessions',        'family_id', 'family', 'own',    'student_id', true),
  ('session_pillars',          'family_id', 'family', 'own',    '(select s.student_id from tutoring_sessions s where s.id = session_id)', true),
  ('session_messages',         'family_id', 'family', 'own',    '(select s.student_id from tutoring_sessions s where s.id = session_id)', true),
  ('questions',                'family_id', 'family', 'own',    'student_id', false),
  ('question_keys',            'family_id', 'denied', 'denied', null, false),
  ('assessments',              'family_id', 'family', 'own',    'student_id', true),
  ('assessment_items',         'family_id', 'family', 'own',    '(select a.student_id from assessments a where a.id = assessment_id)', true),
  ('answers',                  'family_id', 'family', 'own',    'student_id', true),
  ('mastery',                  'family_id', 'family', 'own',    'student_id', false),
  ('mastery_events',           'family_id', 'family', 'own',    'student_id', false),
  ('misconceptions',           'family_id', 'family', 'own',    'student_id', false),
  ('achievements',             'family_id', 'family', 'own',    'student_id', false),
  ('study_availability',       'family_id', 'family', 'own',    'student_id', false),
  ('study_plans',              'family_id', 'family', 'own',    'student_id', false),
  ('study_tasks',              'family_id', 'family', 'own',    'student_id', true),
  ('email_connections',        'family_id', 'family', 'none',   null, false),
  ('processed_emails',         'family_id', 'family', 'none',   null, false),
  ('integration_secrets',      'family_id', 'denied', 'denied', null, false),
  ('notification_preferences', 'family_id', 'family', 'own',    'recipient_student_id', true),
  ('notifications',            'family_id', 'family', 'own',    'recipient_student_id', false),
  ('safety_alerts',            'family_id', 'family', 'none',   null, false),
  ('ai_usage',                 'family_id', 'none',   'none',   null, false),
  ('audit_log',                'family_id', 'family', 'none',   null, false),
  ('data_requests',            'family_id', 'family', 'none',   null, false);

-- ---------- catalog checks (generic) ----------
-- DB-02: every table in public has RLS enabled AND forced.
select pg_temp.assert(false, format('DB-02 table public.%s lacks enabled+forced RLS', c.relname))
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p')
  and not (c.relrowsecurity and c.relforcerowsecurity);

-- DB-05: every table in public has an expectation (and so fixtures and checks) here.
select pg_temp.assert(false, format('DB-05 table public.%s is not covered by rls_isolation.sql (add fixtures + an expect row)', c.relname))
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p')
  and c.relname not in (select tbl from expect);
select pg_temp.assert(false, format('expect row for missing table %s', e.tbl))
from expect e where to_regclass('public.' || e.tbl) is null;

-- Every view in public runs with the caller's rights, so table RLS applies through it.
select pg_temp.assert(false, format('view public.%s must be created with (security_invoker = true)', c.relname))
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'v'
  and not coalesce('security_invoker=true' = any (c.reloptions), false);

-- Expected counts and sample rows, computed as superuser.
do $$
declare e record; fam_a constant uuid := '0000000a-0000-0000-0000-000000000000';
        fam_b constant uuid := '0000000b-0000-0000-0000-000000000000';
        sofia constant uuid := '5a100000-0000-0000-0000-000000000000';
        mateo constant uuid := '5a200000-0000-0000-0000-000000000000';
        r expect%rowtype;
begin
  for e in select * from expect loop
    r := e;
    execute format('select count(*) from %I', e.tbl) into r.n_total;
    if e.fam_expr is null then
      execute format('select to_jsonb(x) from %I x limit 1', e.tbl) into r.sample_a;
      r.sample_b := r.sample_a;
      perform pg_temp.assert(r.n_total > 0, format('fixture rows in %s', e.tbl));
    else
      execute format('select count(*) from %I where %s = %L', e.tbl, e.fam_expr, fam_a) into r.n_a;
      execute format('select count(*) from %I where %s = %L', e.tbl, e.fam_expr, fam_b) into r.n_b;
      perform pg_temp.assert(r.n_a > 0 and r.n_b > 0, format('fixture rows for both families in %s', e.tbl));
      execute format('select to_jsonb(x) from %I x where %s = %L limit 1', e.tbl, e.fam_expr, fam_b) into r.sample_b;
      if e.owner_expr is null then
        execute format('select to_jsonb(x) from %I x where %s = %L limit 1', e.tbl, e.fam_expr, fam_a) into r.sample_a;
      else
        execute format('select count(*) from %I where %s = %L and %s = %L', e.tbl, e.fam_expr, fam_a, e.owner_expr, sofia) into r.n_sofia;
        perform pg_temp.assert(r.n_sofia > 0 and r.n_sofia < r.n_a,
          format('fixtures in %s: Sofía has rows and so does someone else in family A', e.tbl));
        execute format('select to_jsonb(x) from %I x where %s = %L limit 1', e.tbl, e.owner_expr, sofia) into r.sample_a;
        execute format('select to_jsonb(x) from %I x where %s = %L limit 1', e.tbl, e.owner_expr, mateo) into r.sample_sibling;
      end if;
    end if;
    update expect set n_total = r.n_total, n_a = r.n_a, n_b = r.n_b, n_sofia = r.n_sofia,
                      sample_a = r.sample_a, sample_b = r.sample_b, sample_sibling = r.sample_sibling
    where tbl = e.tbl;
  end loop;
end $$;
grant select on expect to authenticated;

-- insert into <tbl> a copy of a sample row (generated / identity-always columns left out).
-- Columns the current role may not insert (server-only columns, DB-15) are left out too,
-- so the statement is rejected by RLS rather than by a column privilege; a table with no
-- insertable column at all keeps every column (and fails on the table privilege).
create function pg_temp.insert_stmt(tbl text, sample jsonb) returns text language sql stable as $$
  select format('insert into %I (%s) select %s from jsonb_populate_record(null::%I, %L::jsonb)',
                tbl, coalesce(c.allowed, c.cols), coalesce(c.allowed, c.cols), tbl, sample)
  from (select string_agg(quote_ident(a.attname), ', ' order by a.attnum) as cols,
               string_agg(quote_ident(a.attname), ', ' order by a.attnum)
                 filter (where has_column_privilege(a.attrelid, a.attnum, 'INSERT')) as allowed
        from pg_attribute a
        where a.attrelid = ('public.' || quote_ident(tbl))::regclass and a.attnum > 0
          and not a.attisdropped and a.attgenerated = '' and a.attidentity <> 'a') c
$$;

-- Generic read checks for the current claims.
--   actor: guardian | student | anonymous (no usable claims)
create function pg_temp.check_reads(actor text) returns void language plpgsql as $$
declare e record; mode text; n bigint; expected bigint;
        fam_a constant uuid := '0000000a-0000-0000-0000-000000000000';
        sofia constant uuid := '5a100000-0000-0000-0000-000000000000';
begin
  for e in select * from pg_temp.expect order by tbl loop
    mode := case actor when 'guardian' then e.guardian_mode
                       when 'student' then e.student_mode
                       else case when e.guardian_mode in ('global', 'denied') then e.guardian_mode else 'none' end end;
    if mode = 'denied' then
      perform pg_temp.expect_denied(format('select count(*) from %I', e.tbl),
                                    format('%s can select from %s', actor, e.tbl));
      continue;
    end if;
    execute format('select count(*) from %I', e.tbl) into n;
    expected := case mode when 'global' then e.n_total when 'family' then e.n_a
                          when 'own' then e.n_sofia else 0 end;
    perform pg_temp.assert(n = expected,
      format('%s sees %s rows in %s, expected %s (%s)', actor, n, e.tbl, expected, mode));
    if e.fam_expr is not null then
      execute format('select count(*) from %I where %s is distinct from %L', e.tbl, e.fam_expr, fam_a) into n;
      perform pg_temp.assert(n = 0, format('%s sees another family''s rows in %s', actor, e.tbl));
    end if;
    if mode = 'own' then
      execute format('select count(*) from %I where %s is distinct from %L', e.tbl, e.owner_expr, sofia) into n;
      perform pg_temp.assert(n = 0, format('%s sees a sibling''s rows in %s', actor, e.tbl));
    end if;
  end loop;
end $$;

-- Generic write checks for the current claims.
create function pg_temp.check_writes(actor text) returns void language plpgsql as $$
declare e record; n bigint; cond text;
        fam_a constant uuid := '0000000a-0000-0000-0000-000000000000';
        fam_b constant uuid := '0000000b-0000-0000-0000-000000000000';
        sofia constant uuid := '5a100000-0000-0000-0000-000000000000';
begin
  for e in select * from pg_temp.expect order by tbl loop
    -- Inserting another family's row is always rejected.
    perform pg_temp.expect_denied(pg_temp.insert_stmt(e.tbl, e.sample_b),
                                  format('%s inserted a family B row into %s', actor, e.tbl));
    if actor = 'student' and not e.student_writes then
      -- Read-only (or hidden) for students, even their own rows.
      perform pg_temp.expect_denied(pg_temp.insert_stmt(e.tbl, e.sample_a),
                                    format('student inserted into read-only %s', e.tbl));
    end if;
    if actor = 'student' and e.student_writes then
      perform pg_temp.expect_denied(pg_temp.insert_stmt(e.tbl, e.sample_sibling),
                                    format('student inserted a sibling''s row into %s', e.tbl));
    end if;
    if actor = 'anonymous' then
      perform pg_temp.expect_denied(pg_temp.insert_stmt(e.tbl, e.sample_a),
                                    format('no-claims session inserted into %s', e.tbl));
    end if;
    if e.fam_expr is null then continue; end if;

    -- Rows the caller must not touch: other families; for students also siblings'
    -- rows and every row of a table they cannot write.
    cond := format('%s is distinct from %L', e.fam_expr, fam_a);
    if actor = 'student' then
      cond := case when e.student_writes then format('%s or %s is distinct from %L', cond, e.owner_expr, sofia)
                   else 'true' end;
    elsif actor = 'anonymous' then
      cond := 'true';
    end if;
    n := pg_temp.affected(format('update %I set %s = %s where %s', e.tbl, e.fam_expr, e.fam_expr, cond));
    perform pg_temp.assert(n = 0, format('%s updated %s forbidden rows in %s', actor, n, e.tbl));
    n := pg_temp.affected(format('delete from %I where %s', e.tbl, cond));
    perform pg_temp.assert(n = 0, format('%s deleted %s forbidden rows in %s', actor, n, e.tbl));

    -- Moving an own row to family B is rejected (RLS, or the composite FK [DB-03]).
    if e.fam_expr = 'family_id'
       and ((actor = 'guardian' and e.guardian_mode = 'family') or (actor = 'student' and e.student_writes)) then
      perform pg_temp.expect_denied(
        -- by id when the table has one: ctid needs table-level SELECT, which tables with
        -- server-only columns (DB-15) do not grant.
        format('update %1$I set family_id = %2$L where %3$s = (select %3$s from %4$I where %5$s limit 1)',
               e.tbl, fam_b,
               case when exists (select 1 from pg_attribute a where a.attrelid = ('public.' || e.tbl)::regclass
                                 and a.attname = 'id') then 'id' else 'ctid' end,
               e.tbl,
               case when actor = 'student' then format('%s = %L', e.owner_expr, sofia) else 'true' end),
        format('%s moved a %s row to family B', actor, e.tbl),
        case when e.tbl = 'consents' then array['23503', 'P0001'] else array['23503'] end);
    end if;
  end loop;
end $$;

-- ---------- guardian of family A ----------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","app_role":"guardian","family_id":"0000000a-0000-0000-0000-000000000000"}', true);

select pg_temp.check_reads('guardian');
select pg_temp.check_writes('guardian');

-- BE-SAF-02 interim: `abuse` alerts are admin-only; the guardian sees other categories only.
reset role;
insert into safety_alerts (id, family_id, student_id, session_id, message_id, category, severity, excerpt)
  values (pg_temp.id('d1', 'a1'), '0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000',
          pg_temp.id('30', 'a1'), pg_temp.id('31', 'a1'), 'abuse', 'high', 'x');
set local role authenticated;
select pg_temp.assert((select count(*) from safety_alerts where category = 'abuse') = 0,
                      'guardian A cannot read abuse alerts [BE-SAF-02]');
select pg_temp.assert((select count(*) from safety_alerts where category = 'distress') > 0,
                      'guardian A still reads distress alerts [BE-SAF-02]');
select pg_temp.assert(pg_temp.affected($$ update safety_alerts set excerpt = 'y' where id = pg_temp.id('d1', 'a1') $$) = 0,
                      'guardian A updated an abuse alert [BE-SAF-02]');
select pg_temp.assert(pg_temp.affected($$ delete from safety_alerts where id = pg_temp.id('d1', 'a1') $$) = 0,
                      'guardian A deleted an abuse alert [BE-SAF-02]');
select pg_temp.expect_denied($$
  update safety_alerts set category = 'abuse' where id = pg_temp.id('d0', 'a1') $$,
  'guardian A re-categorized an alert as abuse [BE-SAF-02]');
select pg_temp.expect_denied($$
  insert into safety_alerts (family_id, student_id, category, severity, excerpt)
  values ('0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000', 'abuse', 'low', 'x') $$,
  'guardian A inserted an abuse alert [BE-SAF-02]');

-- BE-SAF-02 interim: admin audit rows on an abuse alert are hidden from the guardian; rows on
-- alerts the guardian can see stay visible (BE-ADM-01).
reset role;
insert into audit_log (actor_role, family_id, action, entity_type, entity_id) values
  ('admin', '0000000a-0000-0000-0000-000000000000', 'admin.view_safety_alert_excerpt', 'safety_alert', pg_temp.id('d1', 'a1')),
  ('admin', '0000000a-0000-0000-0000-000000000000', 'admin.view_safety_alert_excerpt', 'safety_alert', pg_temp.id('d0', 'a1'));
set local role authenticated;
select pg_temp.assert((select count(*) from audit_log where entity_id = pg_temp.id('d1', 'a1')) = 0,
                      'guardian A sees admin audit rows on an abuse alert [BE-SAF-02]');
select pg_temp.assert((select count(*) from audit_log where entity_id = pg_temp.id('d0', 'a1')) = 1,
                      'guardian A still sees admin audit rows on a distress alert [BE-ADM-01]');

select pg_temp.assert((select count(*) from students) = 2, 'guardian A sees exactly 2 students');
select pg_temp.assert((select count(*) from current_consents) > 0
                      and (select count(*) from current_consents where family_id <> '0000000a-0000-0000-0000-000000000000') = 0,
                      'guardian A sees only family A in current_consents');
select pg_temp.assert((select count(*) from subject_coverage) = 2, 'guardian A sees coverage of both children');
select pg_temp.assert((select count(*) from family_ai_spend_month) = 0, 'guardian cannot read ai spend');

-- DB-33 guardian read audit: actor and family come from the claims, only read.* actions.
select app.audit_guardian_read('read.transcript', 'tutoring_session', pg_temp.id('30', 'a1'), '{"studentId":"5a100000-0000-0000-0000-000000000000"}');
select pg_temp.assert((select count(*) from audit_log
                       where action = 'read.transcript' and entity_id = pg_temp.id('30', 'a1')
                         and family_id = '0000000a-0000-0000-0000-000000000000' and actor_role = 'guardian'
                         and actor_id = (select id from profiles where auth_user_id = '00000000-0000-0000-0000-0000000000a1')) = 1,
                      'guardian read audit row written for family A with the guardian as actor');
select pg_temp.expect_denied($$ select app.audit_guardian_read('delete.student', 'student', null) $$,
  'guardian forged a non-read audit action', array['22023']);
select pg_temp.expect_denied($$ insert into audit_log (family_id, action, entity_type) values ('0000000a-0000-0000-0000-000000000000', 'read.x', 'x') $$,
  'guardian inserted into audit_log directly');

-- Guardian A writes in its own family (positive cases).
insert into topics (family_id, student_id, subject_id, title, grade, source)
values ('0000000a-0000-0000-0000-000000000000', '5a200000-0000-0000-0000-000000000000',
        '50b00000-0000-0000-0000-000000000000', 'Nuevo tema', 7, 'manual');
update school_events set title = 'Examen parcial' where id = pg_temp.id('70', 'a0');
select pg_temp.expect_denied($$
  insert into topics (family_id, student_id, subject_id, title, grade, source)
  values ('0000000b-0000-0000-0000-000000000000', '5b100000-0000-0000-0000-000000000000',
          '50b00000-0000-0000-0000-000000000000', 'Hack', 5, 'manual') $$,
  'guardian A inserted a topic into family B');
select pg_temp.expect_denied($$
  insert into topics (family_id, student_id, subject_id, title, grade, source)
  values ('0000000a-0000-0000-0000-000000000000', '5b100000-0000-0000-0000-000000000000',
          '50b00000-0000-0000-0000-000000000000', 'Hack', 5, 'manual') $$,
  'guardian A attached a topic to a family B student', array['23503']);

-- DB-15 server-only columns: guardians cannot read llm_content or forge grades.
select pg_temp.assert((select count(*) from session_messages where content is not null) > 0,
                      'guardian A reads the client columns of session_messages');
select pg_temp.expect_denied($$ select llm_content from session_messages $$,
  'guardian A read session_messages.llm_content [DB-15]');
select pg_temp.expect_denied($$ select * from session_messages $$,
  'guardian A read session_messages with select * (includes llm_content) [DB-15]');
select pg_temp.expect_denied($$
  update session_messages set llm_content = '[]' where id = pg_temp.id('31', 'a1') $$,
  'guardian A wrote session_messages.llm_content [DB-15]');
select pg_temp.expect_denied($$
  update session_messages set content = 'editado' where id = pg_temp.id('31', 'a1') $$,
  'guardian A rewrote a tutor message [DB-19]');
select pg_temp.expect_denied($$
  insert into session_messages (family_id, session_id, seq, role, content)
  values ('0000000a-0000-0000-0000-000000000000', pg_temp.id('30', 'a1'), 61, 'tutor', 'falso') $$,
  'guardian A inserted a tutor message [DB-19]');
select pg_temp.assert(pg_temp.affected($$ delete from session_messages where id = pg_temp.id('31', 'a1') $$) = 0,
                      'guardian A deleted a tutor message [DB-19]');
select pg_temp.expect_denied($$ delete from tutoring_sessions where id = pg_temp.id('30', 'a1') $$,
  'guardian A deleted a session and, by cascade, its tutor history [DB-19]');
select pg_temp.expect_denied($$ select turn_events from session_messages $$,
  'guardian A read session_messages.turn_events [DB-15] [BE-TUT-02]');
select pg_temp.expect_denied($$
  update answers set is_correct = true, score = 1 where id = pg_temp.id('42', 'a1') $$,
  'guardian A graded an answer [DB-15]');
select pg_temp.assert((select count(score) + count(*) from answers) > 0,
                      'guardian A reads answers including grading columns');

-- DB-16 PIN hashes are server-only: guardians read has_pin, never pin_hash (own, other
-- adults' or their children's), and cannot write it.
select pg_temp.assert((select count(*) from profiles where has_pin is not null) > 0
                      and (select count(*) from students where has_pin is not null) = 2,
                      'guardian A reads has_pin on profiles and students [DB-16]');
select pg_temp.expect_denied($$ select pin_hash from profiles $$,
  'guardian A read profiles.pin_hash [DB-16]');
select pg_temp.expect_denied($$ select * from profiles $$,
  'guardian A read profiles with select * (includes pin_hash) [DB-16]');
select pg_temp.expect_denied($$ select count(*) from profiles where pin_hash is not null $$,
  'guardian A filtered on profiles.pin_hash [DB-16]');
select pg_temp.expect_denied($$ select pin_hash from students $$,
  'guardian A read students.pin_hash [DB-16]');
select pg_temp.expect_denied($$ select * from students $$,
  'guardian A read students with select * (includes pin_hash) [DB-16]');
select pg_temp.expect_denied($$
  update profiles set pin_hash = 'x' where auth_user_id = '00000000-0000-0000-0000-0000000000a1' $$,
  'guardian A wrote profiles.pin_hash [DB-16]');
select pg_temp.expect_denied($$
  update students set pin_hash = 'x' where id = '5a100000-0000-0000-0000-000000000000' $$,
  'guardian A wrote students.pin_hash [DB-16]');
select pg_temp.expect_denied($$
  insert into students (family_id, display_name, birth_date, grade, level, pin_hash)
  values ('0000000a-0000-0000-0000-000000000000', 'X', '2016-01-01', 4, 'primary', 'x') $$,
  'guardian A inserted a student with a pin_hash [DB-16]');
-- DB-17 students.school_name stays readable and writable by guardians after the DB-16
-- column grants (free-text school, BE-AUTH-02).
update students set school_name = 'Escuela Test' where id = '5a100000-0000-0000-0000-000000000000';
select pg_temp.assert((select school_name from students
                       where id = '5a100000-0000-0000-0000-000000000000') = 'Escuela Test',
                      'guardian A reads and writes students.school_name [DB-17]');
update students set school_name = null where id = '5a100000-0000-0000-0000-000000000000';
-- DB-18 students.interest_other and interests stay readable and writable by guardians
-- after the DB-16 column grants (M01-R05, BE-AUTH-02).
update students set interest_other = 'volcanes', interests = '{space}'
  where id = '5a100000-0000-0000-0000-000000000000';
select pg_temp.assert((select interest_other = 'volcanes' and interests = '{space}' from students
                       where id = '5a100000-0000-0000-0000-000000000000'),
                      'guardian A reads and writes students.interest_other [DB-18]');
update students set interest_other = null where id = '5a100000-0000-0000-0000-000000000000';

-- BE-AUTH-01 onboarding (guardian_self_insert): a guardian may insert only its own
-- guardian profile, in the family of its claims.
select pg_temp.expect_denied($$
  insert into profiles (auth_user_id, family_id, role, display_name, email)
  values ('00000000-0000-0000-0000-0000000000b1', '0000000a-0000-0000-0000-000000000000', 'guardian', 'X', 'x@example.com') $$,
  'guardian A inserted a profile for another auth user');
select pg_temp.expect_denied($$
  insert into profiles (auth_user_id, family_id, role, display_name, email)
  values ('00000000-0000-0000-0000-0000000000a1', '0000000b-0000-0000-0000-000000000000', 'guardian', 'X', 'x@example.com') $$,
  'guardian A inserted a profile into family B');
select pg_temp.expect_denied($$
  insert into profiles (auth_user_id, family_id, role, display_name, email)
  values ('00000000-0000-0000-0000-0000000000a1', '0000000a-0000-0000-0000-000000000000', 'admin', 'X', 'x@example.com') $$,
  'guardian A inserted an admin profile');
-- Positive case: a new guardian (auth user c1, no profile yet) onboarding creates its
-- family and its own guardian profile (BE-AUTH-01).
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c9","app_role":"guardian","family_id":"0000000c-0000-0000-0000-000000000000"}', true);
insert into families (id, name) values ('0000000c-0000-0000-0000-000000000000', 'Familia C');
insert into profiles (auth_user_id, family_id, role, display_name, email, is_family_owner)
values ('00000000-0000-0000-0000-0000000000c9', '0000000c-0000-0000-0000-000000000000', 'guardian', 'Carla', 'c@example.com', true);
select pg_temp.assert((select count(*) from profiles) = 1, 'new guardian sees its own profile after onboarding');
select pg_temp.expect_denied($$
  insert into profiles (auth_user_id, family_id, role, display_name, email)
  values ('00000000-0000-0000-0000-0000000000c9', '0000000c-0000-0000-0000-000000000000', 'guardian', 'Otra', 'c2@example.com') $$,
  'new guardian inserted a second profile', array['23505']);

-- ---------- student Sofía (family A) ----------
select set_config('request.jwt.claims',
  '{"sub":"5a100000-0000-0000-0000-000000000000","app_role":"student","family_id":"0000000a-0000-0000-0000-000000000000","student_id":"5a100000-0000-0000-0000-000000000000"}', true);

select pg_temp.check_reads('student');
select pg_temp.check_writes('student');

select pg_temp.assert((select count(*) from students) = 1, 'student sees only herself');
select pg_temp.expect_denied($$ select app.audit_guardian_read('read.transcript', 'tutoring_session', null) $$,
  'student wrote a guardian read audit row');
select pg_temp.assert((select count(*) from learning_objectives where id = pg_temp.id('11', 'a2')) = 0,
                      'student does not see the sibling''s learning objective');
select pg_temp.assert((select count(*) from learning_objectives) = 1, 'student sees only her own objective');
select pg_temp.assert((select count(*) from school_event_topics) = 1, 'student sees only her own evaluated topics');
select pg_temp.assert((select count(*) from current_consents) = 0, 'student cannot read consents');
select pg_temp.assert((select count(*) from subject_coverage) = 1, 'student sees only her own coverage');
select pg_temp.assert((select count(*) from family_ai_spend_month) = 0, 'student cannot read ai spend');
select pg_temp.assert((select count(*) from profiles) = 0, 'student cannot read profiles (guardian pin_hash) [DB-13]');
select pg_temp.expect_denied($$
  insert into profiles (auth_user_id, family_id, role, display_name, email)
  values ('00000000-0000-0000-0000-0000000000a1', '0000000a-0000-0000-0000-000000000000', 'guardian', 'X', 'x@example.com') $$,
  'student inserted a guardian profile [BE-AUTH-01]');
select pg_temp.expect_denied($$ select pin_hash from students $$,
  'student read her own students.pin_hash [DB-16]');
select pg_temp.expect_denied($$ select * from students $$,
  'student read students with select * (includes pin_hash) [DB-16]');
select pg_temp.assert((select count(*) from students where has_pin is not null) = 1,
                      'student reads her own has_pin [DB-16]');

-- Student write tables: her own activity is accepted...
insert into materials (id, family_id, student_id, topic_id, kind, uploaded_by_role)
values (pg_temp.id('20', 'f1'), '0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000',
        pg_temp.id('10', 'a1'), 'photo', 'student');
insert into material_pages (family_id, material_id, page_number, storage_path)
values ('0000000a-0000-0000-0000-000000000000', pg_temp.id('20', 'f1'), 1, 'materials/x/1.jpg');
insert into material_chunks (family_id, student_id, material_id, content)
values ('0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000', pg_temp.id('20', 'f1'), 'texto');
insert into uploads (family_id, student_id, purpose, content_type, size_bytes, storage_path, created_by_role, expires_at)
values ('0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000', 'material', 'image/jpeg', 10,
        'materials/0000000a-0000-0000-0000-000000000000/uploads/f1.jpg', 'student', now() + interval '1 day');
update uploads set status = 'attached', attached_at = now(), material_id = pg_temp.id('20', 'f1'), page_number = 1
where storage_path = 'materials/0000000a-0000-0000-0000-000000000000/uploads/f1.jpg';
select pg_temp.assert((select count(*) from uploads where purpose = 'calendar_import') = 0,
                      'student cannot see the family''s calendar-import uploads');
update tutoring_sessions set status = 'completed' where id = pg_temp.id('30', 'a1');
insert into tutoring_sessions (id, family_id, student_id, topic_id)
values (pg_temp.id('30', 'f1'), '0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000',
        pg_temp.id('10', 'a1'));
insert into session_pillars (session_id, objective_id, family_id, position)
values (pg_temp.id('30', 'f1'), pg_temp.id('11', 'a1'), '0000000a-0000-0000-0000-000000000000', 0);
insert into session_messages (family_id, session_id, seq, role, content)
values ('0000000a-0000-0000-0000-000000000000', pg_temp.id('30', 'f1'), 1, 'student', 'hola');
insert into assessments (id, family_id, student_id, topic_id, mode)
values (pg_temp.id('41', 'f1'), '0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000',
        pg_temp.id('10', 'a1'), 'practice');
insert into assessment_items (assessment_id, question_id, family_id, position)
values (pg_temp.id('41', 'f1'), pg_temp.id('40', 'a1'), '0000000a-0000-0000-0000-000000000000', 1);
insert into answers (family_id, student_id, question_id, assessment_id, response)
values ('0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000',
        pg_temp.id('40', 'a1'), pg_temp.id('41', 'f1'), '{"optionIds":["a"]}');
insert into answers (family_id, student_id, question_id, session_id, response)
values ('0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000',
        pg_temp.id('40', 'a1'), pg_temp.id('30', 'f1'), '{"optionIds":["a"]}');
insert into study_tasks (family_id, plan_id, student_id, kind, topic_id, objective_id, session_id, scheduled_for, duration_minutes)
values ('0000000a-0000-0000-0000-000000000000', pg_temp.id('50', 'a1'), '5a100000-0000-0000-0000-000000000000', 'lesson',
        pg_temp.id('10', 'a1'), pg_temp.id('11', 'a1'), pg_temp.id('30', 'f1'), '2027-02-03 22:00+00', 20);
update study_tasks set status = 'done' where id = pg_temp.id('51', 'a1');
delete from session_messages where session_id = pg_temp.id('30', 'f1');
select pg_temp.assert((select count(*) from tutoring_sessions) = 2, 'student sees her two sessions');

-- DB-15 server-only columns: the student writes her messages and answers, but never
-- llm_content or grading fields; she can read the grading of answers she already gave.
select pg_temp.expect_denied($$ select llm_content from session_messages $$,
  'student read session_messages.llm_content [DB-15]');
select pg_temp.expect_denied($$
  insert into session_messages (family_id, session_id, seq, role, content, llm_content)
  values ('0000000a-0000-0000-0000-000000000000', pg_temp.id('30', 'a1'), 50, 'student', 'x', '[]') $$,
  'student inserted session_messages.llm_content [DB-15]');
select pg_temp.expect_denied($$
  update session_messages set llm_content = '[]' where id = pg_temp.id('31', 'a1') $$,
  'student updated session_messages.llm_content [DB-15]');
select pg_temp.expect_denied($$ select turn_events from session_messages $$,
  'student read session_messages.turn_events [DB-15] [BE-TUT-02]');
select pg_temp.expect_denied($$
  update session_messages set turn_events = '{}' where id = pg_temp.id('31', 'a1') $$,
  'student forged a stored turn result [DB-15] [BE-TUT-02]');
-- DB-19 tutor history is append-only: the student cannot rewrite, forge or remove tutor rows.
select pg_temp.expect_denied($$
  update session_messages set content = 'editado' where id = pg_temp.id('31', 'a1') $$,
  'student rewrote a tutor message [DB-19]');
select pg_temp.expect_denied($$
  update session_messages set role = 'student' where id = pg_temp.id('31', 'a1') $$,
  'student changed the role of a tutor message [DB-19]');
select pg_temp.expect_denied($$
  insert into session_messages (family_id, session_id, seq, role, content)
  values ('0000000a-0000-0000-0000-000000000000', pg_temp.id('30', 'a1'), 60, 'tutor', 'falso') $$,
  'student inserted a tutor message [DB-19]');
select pg_temp.assert(pg_temp.affected($$ delete from session_messages where id = pg_temp.id('31', 'a1') $$) = 0,
                      'student deleted a tutor message [DB-19]');
select pg_temp.assert(pg_temp.affected($$ delete from session_messages where id = pg_temp.id('32', 'a1') $$) = 0,
                      'student deleted her message of a committed turn [DB-19]');
select pg_temp.expect_denied($$ delete from tutoring_sessions where id = pg_temp.id('30', 'a1') $$,
  'student deleted a session and, by cascade, its tutor history [DB-19]');
select pg_temp.expect_denied($$
  insert into answers (family_id, student_id, question_id, session_id, response, score, is_correct)
  values ('0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000',
          pg_temp.id('40', 'a1'), pg_temp.id('30', 'a1'), '{}', 1, true) $$,
  'student inserted a pre-graded answer [DB-15]');
select pg_temp.expect_denied($$
  update answers set is_correct = true where id = pg_temp.id('42', 'a1') $$,
  'student marked her own answer correct [DB-15]');
select pg_temp.expect_denied($$
  update answers set score = 1 where id = pg_temp.id('42', 'a1') $$,
  'student changed her own score [DB-15]');
select pg_temp.expect_denied($$
  update answers set feedback = 'x', grading = '{}', graded_by = null, graded_at = now()
  where id = pg_temp.id('42', 'a1') $$,
  'student wrote grading fields on her own answer [DB-15]');
update answers set response = '{"optionIds":["b"]}' where id = pg_temp.id('42', 'a1');
select pg_temp.assert((select count(*) from answers where id = pg_temp.id('42', 'a1') and is_correct is null) = 1,
                      'student reads the grading columns of her own answer');

-- ...but rows that point at a sibling's data are rejected, even with her own student_id.
select pg_temp.expect_denied($$
  insert into materials (family_id, student_id, topic_id, kind, uploaded_by_role)
  values ('0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000',
          pg_temp.id('10', 'a2'), 'photo', 'student') $$,
  'student filed a material under the sibling''s topic');
select pg_temp.expect_denied($$
  insert into material_pages (family_id, material_id, page_number, storage_path)
  values ('0000000a-0000-0000-0000-000000000000', pg_temp.id('20', 'a2'), 9, 'materials/x/9.jpg') $$,
  'student added a page to the sibling''s material');
select pg_temp.expect_denied($$
  insert into material_chunks (family_id, student_id, material_id, content)
  values ('0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000',
          pg_temp.id('20', 'a2'), 'texto') $$,
  'student added a chunk to the sibling''s material');
select pg_temp.expect_denied($$
  insert into uploads (family_id, student_id, purpose, status, content_type, size_bytes, storage_path,
                       created_by_role, material_id, page_number, expires_at, attached_at)
  values ('0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000', 'material', 'attached',
          'image/jpeg', 10, 'materials/x/uploads/sib.jpg', 'student', pg_temp.id('20', 'a2'), 1,
          now() + interval '1 day', now()) $$,
  'student attached an upload to the sibling''s material');
select pg_temp.expect_denied($$
  insert into uploads (family_id, student_id, purpose, content_type, size_bytes, storage_path, created_by_role, expires_at)
  values ('0000000a-0000-0000-0000-000000000000', null, 'calendar_import', 'text/csv', 10,
          'imports/x/s.csv', 'student', now() + interval '1 day') $$,
  'student created a family-level calendar-import upload', array['23514']);
select pg_temp.expect_denied($$
  insert into tutoring_sessions (family_id, student_id, topic_id)
  values ('0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000', pg_temp.id('10', 'a2')) $$,
  'student opened a session on the sibling''s topic');
select pg_temp.expect_denied($$
  insert into session_pillars (session_id, objective_id, family_id, position)
  values (pg_temp.id('30', 'a2'), pg_temp.id('11', 'a1'), '0000000a-0000-0000-0000-000000000000', 5) $$,
  'student added a pillar to the sibling''s session');
select pg_temp.expect_denied($$
  insert into session_pillars (session_id, objective_id, family_id, position)
  values (pg_temp.id('30', 'f1'), pg_temp.id('11', 'a2'), '0000000a-0000-0000-0000-000000000000', 1) $$,
  'student added the sibling''s objective as a pillar');
select pg_temp.expect_denied($$
  insert into session_messages (family_id, session_id, seq, role, content)
  values ('0000000a-0000-0000-0000-000000000000', pg_temp.id('30', 'a2'), 99, 'student', 'x') $$,
  'student wrote into the sibling''s session');
select pg_temp.expect_denied($$
  insert into assessments (family_id, student_id, topic_id, mode)
  values ('0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000',
          pg_temp.id('10', 'a2'), 'practice') $$,
  'student opened an assessment on the sibling''s topic');
select pg_temp.expect_denied($$
  insert into assessment_items (assessment_id, question_id, family_id, position)
  values (pg_temp.id('41', 'a2'), pg_temp.id('40', 'a1'), '0000000a-0000-0000-0000-000000000000', 7) $$,
  'student added an item to the sibling''s assessment');
select pg_temp.expect_denied($$
  insert into assessment_items (assessment_id, question_id, family_id, position)
  values (pg_temp.id('41', 'f1'), pg_temp.id('40', 'a2'), '0000000a-0000-0000-0000-000000000000', 2) $$,
  'student put the sibling''s question in her assessment');
select pg_temp.expect_denied($$
  insert into answers (family_id, student_id, question_id, assessment_id, response)
  values ('0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000',
          pg_temp.id('40', 'a1'), pg_temp.id('41', 'a2'), '{}') $$,
  'student answered inside the sibling''s assessment');
select pg_temp.expect_denied($$
  insert into answers (family_id, student_id, question_id, session_id, response)
  values ('0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000',
          pg_temp.id('40', 'a2'), pg_temp.id('30', 'f1'), '{}') $$,
  'student answered the sibling''s question');
select pg_temp.expect_denied($$
  insert into answers (family_id, student_id, question_id, session_id, response)
  values ('0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000',
          pg_temp.id('40', 'a1'), pg_temp.id('30', 'a2'), '{}') $$,
  'student answered inside the sibling''s session');
select pg_temp.expect_denied($$
  insert into study_tasks (family_id, plan_id, student_id, kind, scheduled_for, duration_minutes)
  values ('0000000a-0000-0000-0000-000000000000', pg_temp.id('50', 'a2'), '5a100000-0000-0000-0000-000000000000',
          'lesson', '2027-02-03 22:00+00', 20) $$,
  'student added a task to the sibling''s plan');
select pg_temp.expect_denied($$
  insert into study_tasks (family_id, plan_id, student_id, kind, objective_id, scheduled_for, duration_minutes)
  values ('0000000a-0000-0000-0000-000000000000', pg_temp.id('50', 'a1'), '5a100000-0000-0000-0000-000000000000',
          'lesson', pg_temp.id('11', 'a2'), '2027-02-03 22:00+00', 20) $$,
  'student scheduled the sibling''s objective');
select pg_temp.expect_denied($$
  update answers set assessment_id = pg_temp.id('41', 'a2') where id = pg_temp.id('42', 'a1') $$,
  'student moved her answer into the sibling''s assessment');
select pg_temp.expect_denied($$
  update push_tokens set student_id = '5a200000-0000-0000-0000-000000000000' where id = pg_temp.id('82', 'a1') $$,
  'student re-assigned her push token to the sibling');

-- ---------- no claims, and an admin claim without a family ----------
select set_config('request.jwt.claims', '', true);
select pg_temp.check_reads('anonymous');
select pg_temp.check_writes('anonymous');
select pg_temp.assert((select count(*) from students) = 0, 'no claims -> no rows');

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000c1","app_role":"admin"}', true);
select pg_temp.check_reads('anonymous');
select pg_temp.check_writes('anonymous');

reset role;

-- DB-15 the service role (tutor pipeline, graders) writes and reads the server-only columns.
set local role service_role;
update session_messages set llm_content = '[{"type":"text"}]', turn_events = '{"events":[]}'
where id = pg_temp.id('31', 'a1');
update answers set score = 1, is_correct = true, feedback = 'Bien', graded_at = now()
where id = pg_temp.id('42', 'a1');
select pg_temp.assert((select count(llm_content) from session_messages where id = pg_temp.id('31', 'a1')) = 1,
                      'service role reads llm_content');
-- DB-16 the service role (modules/auth/privileged) reads and writes the PIN hashes.
update students set pin_hash = 'argon2-fixture' where id = '5a100000-0000-0000-0000-000000000000';
select pg_temp.assert((select count(pin_hash) from students where id = '5a100000-0000-0000-0000-000000000000') = 1
                      and (select has_pin from students where id = '5a100000-0000-0000-0000-000000000000'),
                      'service role reads students.pin_hash and has_pin follows it [DB-16]');
select pg_temp.assert((select count(*) from profiles where pin_hash is null) > 0,
                      'service role reads profiles.pin_hash [DB-16]');
reset role;

-- DB-13 DB-14 deleting a student or a device removes its lockout and token rows (real deletion)
delete from students where id = '5a100000-0000-0000-0000-000000000000';
select pg_temp.assert((select count(*) from pin_attempts where subject_id = '5a100000-0000-0000-0000-000000000000') = 0,
                      'student delete cascades to pin_attempts');
select pg_temp.assert((select count(*) from student_refresh_tokens where student_id = '5a100000-0000-0000-0000-000000000000') = 0,
                      'student delete cascades to student_refresh_tokens');
select pg_temp.assert((select count(*) from api_idempotency_keys where student_id = '5a100000-0000-0000-0000-000000000000') = 0,
                      'student delete cascades to api_idempotency_keys [DB-23]');
select pg_temp.assert((select count(*) from pin_attempts where family_id = '0000000a-0000-0000-0000-000000000000') > 0,
                      'sibling and guardian lockout rows survive the student delete');
delete from devices where id = pg_temp.id('81', 'a0');
select pg_temp.assert((select count(*) from pin_attempts where family_id = '0000000a-0000-0000-0000-000000000000') = 0,
                      'device delete cascades to pin_attempts');
select pg_temp.assert((select count(*) from student_refresh_tokens where family_id = '0000000a-0000-0000-0000-000000000000') = 0,
                      'device delete cascades to student_refresh_tokens');

-- DB-30 DB-35 a family purge cascades even when its guardian reviewed a safety alert
update safety_alerts set reviewed_by = (select id from profiles where family_id = '0000000b-0000-0000-0000-000000000000' limit 1),
                         status = 'reviewed', reviewed_at = now()
where family_id = '0000000b-0000-0000-0000-000000000000';
delete from families where id = '0000000b-0000-0000-0000-000000000000';
select pg_temp.assert(
  (select count(*) from profiles where family_id = '0000000b-0000-0000-0000-000000000000')
  + (select count(*) from students where family_id = '0000000b-0000-0000-0000-000000000000')
  + (select count(*) from safety_alerts where family_id = '0000000b-0000-0000-0000-000000000000')
  + (select count(*) from data_requests where family_id = '0000000b-0000-0000-0000-000000000000')
  + (select count(*) from api_idempotency_keys where family_id = '0000000b-0000-0000-0000-000000000000') = 0,
  'family delete cascades to profiles, students, safety_alerts, data_requests and api_idempotency_keys [DB-30] [DB-23]');

select 'RLS isolation: all assertions passed' as result;
rollback;
