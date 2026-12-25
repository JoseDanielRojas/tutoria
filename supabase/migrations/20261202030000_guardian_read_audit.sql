-- =============================================================================
-- Guardian read audit + grading indexes [DB-33] [BE-SAF-05] [BE-GRD-07]
--
-- 1. DB-33: reading a child's conversations must write `audit_log`, which is
--    append-only and not writable by `authenticated`. `app.audit_guardian_read`
--    lets the API record the read in the SAME transaction as the read itself
--    (withUserContext), so a read is never served without its audit row. It is
--    SECURITY DEFINER but takes the actor and the family from the request claims
--    (never from arguments), only accepts `read.*` actions and only guardians,
--    so it cannot forge exports, deletions or another family's entries.
-- 2. Indexes for the question bank (unseen questions per objective) and for
--    answer lookups by question (BE-GRD-07).
-- =============================================================================

create or replace function app.audit_guardian_read(
  p_action      text,
  p_entity_type text,
  p_entity_id   uuid,
  p_metadata    jsonb default '{}'
) returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_family  uuid := app.current_family_id();
  v_profile uuid;
begin
  if not app.is_guardian() or v_family is null then
    raise exception 'audit_guardian_read: guardian claims required' using errcode = '42501';
  end if;
  if p_action !~ '^read\.[a-z_]+$' then
    raise exception 'audit_guardian_read: only read.* actions' using errcode = '22023';
  end if;
  select p.id into v_profile
  from profiles p
  where p.auth_user_id = nullif(app.claims()->>'sub', '')::uuid
    and p.family_id = v_family
    and p.role = 'guardian';
  if v_profile is null then
    raise exception 'audit_guardian_read: unknown guardian' using errcode = '42501';
  end if;
  insert into audit_log (actor_id, actor_role, family_id, action, entity_type, entity_id, metadata)
  values (v_profile, 'guardian', v_family, p_action, p_entity_type, p_entity_id,
          coalesce(p_metadata, '{}'));
end $$;

revoke all on function app.audit_guardian_read(text, text, uuid, jsonb) from public;
grant execute on function app.audit_guardian_read(text, text, uuid, jsonb) to authenticated, service_role;

-- 2. Question bank and grading lookups
create index if not exists questions_student_objective_idx on questions (student_id, objective_id);
create index if not exists answers_question_idx on answers (question_id);
create index if not exists assessment_items_question_idx on assessment_items (question_id);
