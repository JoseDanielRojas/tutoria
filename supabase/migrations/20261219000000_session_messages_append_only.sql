-- =============================================================================
-- DB-19: tutor history is append-only for clients [DB-15 follow-up, PR #10 review]
--
-- Guardians read the tutor history of their children (M5, M9). Before this
-- migration `authenticated` could UPDATE `role` and `content` of any message it
-- could see, so a student could rewrite what the tutor said, and could insert
-- or delete tutor rows through the `student_all` policy.
--
-- Now:
--   * nobody but the service role updates `session_messages` (the tutor
--     pipeline writes tutor rows and turn results in tutoring/privileged);
--   * a student inserts only her own `student` messages, in her own sessions,
--     and deletes only those of an unfinished turn (`llm_content is null`:
--     `commitTurn` fills it when the turn is saved). The API removes the student
--     message of a turn that failed before commit (BE-TUT-02); an answered
--     message, which may have raised a safety alert, cannot be removed;
--   * a guardian only reads;
--   * no client deletes `tutoring_sessions`, whose cascade would remove the
--     tutor history without these policies (student deletion and family purge
--     run with the service role).
-- =============================================================================

revoke update on session_messages from authenticated;

drop policy guardian_all on session_messages;
create policy guardian_read on session_messages for select to authenticated
  using (app.is_guardian() and family_id = app.current_family_id());

drop policy student_all on session_messages;
create policy student_read on session_messages for select to authenticated
  using (app.is_student() and app.student_owns_session(session_id));
create policy student_insert on session_messages for insert to authenticated
  with check (app.is_student() and role = 'student'
              and family_id = app.current_family_id()
              and app.student_owns_session(session_id));
create policy student_delete on session_messages for delete to authenticated
  using (app.is_student() and role = 'student' and llm_content is null
         and app.student_owns_session(session_id));

revoke delete on tutoring_sessions from authenticated;
