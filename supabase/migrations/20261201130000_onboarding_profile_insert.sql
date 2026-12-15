-- =============================================================================
-- Onboarding under RLS [BE-AUTH-01, DB-01]
-- `POST /v1/onboarding` runs in withUserContext with claims whose family_id is the
-- new family's id. `families` already allows that insert (guardian_rw); profiles
-- had no insert policy. A guardian may insert only its own guardian profile, in
-- the family of its claims. auth_user_id is unique, so a second profile fails.
-- =============================================================================

create policy guardian_self_insert on profiles for insert to authenticated
  with check (
    app.is_guardian()
    and role = 'guardian'
    and family_id = app.current_family_id()
    and auth_user_id = (app.claims()->>'sub')::uuid
  );
