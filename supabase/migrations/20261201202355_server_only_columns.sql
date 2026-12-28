-- =============================================================================
-- Server-only columns [DB-15] [DB-12] [BE-TUT-03] [BE-GRD-03]
-- Found by the RLS review. Row policies cannot hide or protect single columns, so
-- these use column privileges on role `authenticated` (guardians and students via
-- withUserContext). The service role keeps full access.
--
-- 1. session_messages.llm_content: raw Claude content blocks kept for replay
--    (server only, specs/database.md). `authenticated` may not select, insert or
--    update it. The tutor turn pipeline writes and reads it through a service-role
--    path (it already needs one to read question_keys).
-- 2. answers grading fields (score, is_correct, feedback, grading, graded_by,
--    graded_at): written only by the graders (specs/backend.md §7) through a
--    service-role path, so a student (or a guardian) cannot grade its own answer.
--    `authenticated` keeps SELECT on them: a student sees the result of an answer
--    it already gave, and guardians see progress. The API decides when to show
--    results (e.g. mock exam results only at submit, BE-GRD-05).
--
-- Fail-closed: a column added later to these tables is not visible to
-- `authenticated` until a migration grants it explicitly.
-- =============================================================================

-- 1. session_messages
revoke select, insert, update on session_messages from authenticated;
grant select (id, family_id, session_id, seq, role, client_turn_id, content, input, ui_components, created_at)
  on session_messages to authenticated;
grant insert (id, family_id, session_id, seq, role, client_turn_id, content, input, ui_components, created_at)
  on session_messages to authenticated;
grant update (family_id, session_id, seq, role, client_turn_id, content, input, ui_components)
  on session_messages to authenticated;

-- 2. answers
revoke insert, update on answers from authenticated;
grant insert (id, family_id, student_id, question_id, assessment_id, session_id, response, photo_path, answered_at)
  on answers to authenticated;
grant update (family_id, student_id, question_id, assessment_id, session_id, response, photo_path)
  on answers to authenticated;
