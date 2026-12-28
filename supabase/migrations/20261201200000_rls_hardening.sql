-- =============================================================================
-- RLS hardening [DB-02] [DB-03] [DB-05]
-- Found by the extended supabase/tests/rls_isolation.sql. The init migration is
-- not edited; this migration corrects it.
--
-- 1. DB-02 says RLS is enabled AND forced on every table in public. The global
--    catalog tables and app_settings were only enabled, not forced.
-- 2. Sibling isolation on writes: a student's student_all policies checked only
--    the row's own student_id (or the parent's), so a student could create rows
--    that point at a sibling's data in the same family (an answer inside a
--    sibling's assessment, a chunk on a sibling's material, a session on a
--    sibling's topic, a task in a sibling's plan...). WITH CHECK now also
--    requires every referenced student-owned row to belong to the student.
--    USING clauses (what a student can read/update/delete) are unchanged.
-- 3. DB-03: material_chunks.student_id had no composite FK to students.
-- =============================================================================

-- 1. Force RLS on global tables (policies unchanged: authenticated read only)
alter table subjects            force row level security;
alter table schools             force row level security;
alter table template_topics     force row level security;
alter table template_objectives force row level security;
alter table app_settings        force row level security;

-- 3. Composite FK for material_chunks.student_id
alter table material_chunks
  add constraint material_chunks_student_family_fkey
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade;

-- Ownership helpers for WITH CHECK clauses. SECURITY INVOKER (default), so the
-- lookups also go through RLS; the explicit student_id test keeps them correct
-- even if a parent policy is widened later.
create or replace function app.student_owns_topic(p_topic_id uuid) returns boolean
language sql stable as $$
  select exists (select 1 from topics t
                 where t.id = p_topic_id and t.student_id = app.current_student_id())
$$;

create or replace function app.student_owns_objective(p_objective_id uuid) returns boolean
language sql stable as $$
  select exists (select 1 from learning_objectives lo join topics t on t.id = lo.topic_id
                 where lo.id = p_objective_id and t.student_id = app.current_student_id())
$$;

create or replace function app.student_owns_material(p_material_id uuid) returns boolean
language sql stable as $$
  select exists (select 1 from materials m
                 where m.id = p_material_id and m.student_id = app.current_student_id())
$$;

create or replace function app.student_owns_session(p_session_id uuid) returns boolean
language sql stable as $$
  select exists (select 1 from tutoring_sessions s
                 where s.id = p_session_id and s.student_id = app.current_student_id())
$$;

create or replace function app.student_owns_assessment(p_assessment_id uuid) returns boolean
language sql stable as $$
  select exists (select 1 from assessments a
                 where a.id = p_assessment_id and a.student_id = app.current_student_id())
$$;

create or replace function app.student_owns_question(p_question_id uuid) returns boolean
language sql stable as $$
  select exists (select 1 from questions q
                 where q.id = p_question_id and q.student_id = app.current_student_id())
$$;

create or replace function app.student_owns_plan(p_plan_id uuid) returns boolean
language sql stable as $$
  select exists (select 1 from study_plans p
                 where p.id = p_plan_id and p.student_id = app.current_student_id())
$$;

grant execute on all functions in schema app to authenticated, service_role;

-- 2. Student WITH CHECK: own row AND every referenced student-owned row is own.
alter policy student_all on materials
  with check (app.is_student() and family_id = app.current_family_id()
              and student_id = app.current_student_id()
              and (topic_id is null or app.student_owns_topic(topic_id)));

alter policy student_all on material_chunks
  with check (app.is_student() and family_id = app.current_family_id()
              and student_id = app.current_student_id()
              and app.student_owns_material(material_id));

alter policy student_all on tutoring_sessions
  with check (app.is_student() and family_id = app.current_family_id()
              and student_id = app.current_student_id()
              and app.student_owns_topic(topic_id));

alter policy student_all on assessments
  with check (app.is_student() and family_id = app.current_family_id()
              and student_id = app.current_student_id()
              and app.student_owns_topic(topic_id));

alter policy student_all on answers
  with check (app.is_student() and family_id = app.current_family_id()
              and student_id = app.current_student_id()
              and app.student_owns_question(question_id)
              and (assessment_id is null or app.student_owns_assessment(assessment_id))
              and (session_id is null or app.student_owns_session(session_id)));

alter policy student_all on study_tasks
  with check (app.is_student() and family_id = app.current_family_id()
              and student_id = app.current_student_id()
              and app.student_owns_plan(plan_id)
              and (topic_id is null or app.student_owns_topic(topic_id))
              and (objective_id is null or app.student_owns_objective(objective_id))
              and (session_id is null or app.student_owns_session(session_id))
              and (assessment_id is null or app.student_owns_assessment(assessment_id)));

alter policy student_all on session_pillars
  with check (app.is_student() and app.student_owns_session(session_id)
              and app.student_owns_objective(objective_id));

alter policy student_all on assessment_items
  with check (app.is_student() and app.student_owns_assessment(assessment_id)
              and app.student_owns_question(question_id));
