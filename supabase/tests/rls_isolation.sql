-- RLS isolation test [DB-05]. Run: pnpm db:test  (psql -v ON_ERROR_STOP=1 -f this file)
-- Wrapped in a transaction and rolled back; safe on a local/dev database.
begin;

-- ---------- fixtures (as superuser / service role) ----------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'b@example.com');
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
  ('50b00000-0000-0000-0000-000000000000', 'math', 'Matemáticas', 'Math');
insert into topics (id, family_id, student_id, subject_id, title, grade, source) values
  ('70a10000-0000-0000-0000-000000000000', '0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000', '50b00000-0000-0000-0000-000000000000', 'Fracciones', 4, 'material'),
  ('70a20000-0000-0000-0000-000000000000', '0000000a-0000-0000-0000-000000000000', '5a200000-0000-0000-0000-000000000000', '50b00000-0000-0000-0000-000000000000', 'Ecuaciones', 7, 'material'),
  ('70b10000-0000-0000-0000-000000000000', '0000000b-0000-0000-0000-000000000000', '5b100000-0000-0000-0000-000000000000', '50b00000-0000-0000-0000-000000000000', 'Decimales', 5, 'material');
insert into learning_objectives (id, family_id, topic_id, title) values
  ('0b1a1000-0000-0000-0000-000000000000', '0000000a-0000-0000-0000-000000000000', '70a10000-0000-0000-0000-000000000000', 'Qué es una fracción');
insert into questions (id, family_id, student_id, objective_id, origin, type, difficulty, body) values
  ('0e510000-0000-0000-0000-000000000000', '0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000', '0b1a1000-0000-0000-0000-000000000000', 'bank', 'single_choice', 1, '{"stem":"1/2 es..."}');
insert into question_keys (question_id, family_id, answer_key) values
  ('0e510000-0000-0000-0000-000000000000', '0000000a-0000-0000-0000-000000000000', '{"optionIds":["a"]}');

-- DB-13 PIN lockouts (service-only)
insert into devices (id, family_id, paired_by, name, platform, refresh_token_hash) values
  ('de0a0000-0000-0000-0000-000000000000', '0000000a-0000-0000-0000-000000000000', '000000a1-0000-0000-0000-000000000000', 'Tablet', 'ios', 'x');
insert into pin_attempts (family_id, device_id, subject_kind, subject_id, failed_count) values
  ('0000000a-0000-0000-0000-000000000000', 'de0a0000-0000-0000-0000-000000000000', 'student', '5a100000-0000-0000-0000-000000000000', 2),
  ('0000000a-0000-0000-0000-000000000000', 'de0a0000-0000-0000-0000-000000000000', 'guardian', '000000a1-0000-0000-0000-000000000000', 1);
insert into student_refresh_tokens (family_id, device_id, student_id, token_hash, expires_at) values
  ('0000000a-0000-0000-0000-000000000000', 'de0a0000-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000', 'h1', now() + interval '30 days');

create function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$
begin if not cond then raise exception 'ASSERTION FAILED: %', msg; end if; end $$;

-- ---------- guardian of family A ----------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a1","app_role":"guardian","family_id":"0000000a-0000-0000-0000-000000000000"}', true);

select pg_temp.assert((select count(*) from students) = 2, 'guardian A sees exactly 2 students');
select pg_temp.assert((select count(*) from topics) = 2, 'guardian A sees only family A topics');
select pg_temp.assert((select count(*) from families) = 1, 'guardian A sees one family');
select pg_temp.assert((select count(*) from profiles) = 1, 'guardian A sees only own family adults');

do $$ begin
  insert into topics (family_id, student_id, subject_id, title, grade, source)
  values ('0000000b-0000-0000-0000-000000000000', '5b100000-0000-0000-0000-000000000000',
          '50b00000-0000-0000-0000-000000000000', 'Hack', 5, 'manual');
  raise exception 'ASSERTION FAILED: guardian A inserted into family B';
exception when insufficient_privilege then null; end $$;

do $$ begin
  perform * from question_keys;
  raise exception 'ASSERTION FAILED: authenticated can read question_keys';
exception when insufficient_privilege then null; end $$;

do $$ begin
  perform * from pin_attempts;
  raise exception 'ASSERTION FAILED: guardian can read pin_attempts (DB-13 service-only)';
exception when insufficient_privilege then null; end $$;

do $$ begin
  perform * from student_refresh_tokens;
  raise exception 'ASSERTION FAILED: guardian can read student_refresh_tokens (DB-14 service-only)';
exception when insufficient_privilege then null; end $$;

-- BE-AUTH-01 a guardian can only insert its own profile, in its own family
do $$ begin
  insert into profiles (auth_user_id, family_id, role, display_name, email)
  values ('00000000-0000-0000-0000-0000000000b1', '0000000a-0000-0000-0000-000000000000', 'guardian', 'X', 'x@example.com');
  raise exception 'ASSERTION FAILED: guardian A inserted a profile for another auth user';
exception when insufficient_privilege then null; end $$;

do $$ begin
  insert into profiles (auth_user_id, family_id, role, display_name, email)
  values ('00000000-0000-0000-0000-0000000000a1', '0000000b-0000-0000-0000-000000000000', 'guardian', 'X', 'x@example.com');
  raise exception 'ASSERTION FAILED: guardian A inserted a profile into family B';
exception when insufficient_privilege then null; end $$;

do $$ begin
  insert into profiles (auth_user_id, family_id, role, display_name, email)
  values ('00000000-0000-0000-0000-0000000000a1', '0000000a-0000-0000-0000-000000000000', 'admin', 'X', 'x@example.com');
  raise exception 'ASSERTION FAILED: guardian A inserted an admin profile';
exception when insufficient_privilege then null; end $$;

-- ---------- student Sofía (family A) ----------
select set_config('request.jwt.claims',
  '{"sub":"5a100000-0000-0000-0000-000000000000","app_role":"student","family_id":"0000000a-0000-0000-0000-000000000000","student_id":"5a100000-0000-0000-0000-000000000000"}', true);

select pg_temp.assert((select count(*) from students) = 1, 'student sees only herself');
select pg_temp.assert((select count(*) from topics) = 1, 'student does not see sibling topics');
select pg_temp.assert((select count(*) from learning_objectives) = 1, 'student sees own objectives');
select pg_temp.assert((select count(*) from consents) = 0, 'student cannot read consents');
select pg_temp.assert((select count(*) from questions) = 1, 'student sees own question body');

do $$ begin
  insert into materials (family_id, student_id, kind, uploaded_by_role)
  values ('0000000a-0000-0000-0000-000000000000', '5a200000-0000-0000-0000-000000000000', 'photo', 'student');
  raise exception 'ASSERTION FAILED: student wrote a sibling material';
exception when insufficient_privilege then null; end $$;

insert into materials (family_id, student_id, kind, uploaded_by_role)
values ('0000000a-0000-0000-0000-000000000000', '5a100000-0000-0000-0000-000000000000', 'photo', 'student');

do $$ begin
  perform * from pin_attempts;
  raise exception 'ASSERTION FAILED: student can read pin_attempts (DB-13 service-only)';
exception when insufficient_privilege then null; end $$;

do $$ begin
  perform * from student_refresh_tokens;
  raise exception 'ASSERTION FAILED: student can read student_refresh_tokens (DB-14 service-only)';
exception when insufficient_privilege then null; end $$;
select pg_temp.assert((select count(*) from profiles) = 0, 'student cannot read profiles (guardian pin_hash)');

do $$ begin
  insert into profiles (auth_user_id, family_id, role, display_name, email)
  values ('00000000-0000-0000-0000-0000000000a1', '0000000a-0000-0000-0000-000000000000', 'guardian', 'X', 'x@example.com');
  raise exception 'ASSERTION FAILED: student inserted a guardian profile';
exception when insufficient_privilege then null; end $$;

-- ---------- no claims at all ----------
select set_config('request.jwt.claims', '', true);
select pg_temp.assert((select count(*) from students) = 0, 'no claims -> no rows');

reset role;

-- DB-13 deleting a student or guardian removes their lockout rows (real deletion)
delete from students where id = '5a100000-0000-0000-0000-000000000000';
select pg_temp.assert((select count(*) from pin_attempts where subject_kind = 'student') = 0, 'student delete cascades to pin_attempts');
select pg_temp.assert((select count(*) from student_refresh_tokens) = 0, 'student delete cascades to student_refresh_tokens');
delete from devices where id = 'de0a0000-0000-0000-0000-000000000000';
select pg_temp.assert((select count(*) from pin_attempts) = 0, 'device delete cascades to pin_attempts');

select 'RLS isolation: all assertions passed' as result;
rollback;
