-- =============================================================================
-- PIN hashes are server-only [DB-16] [DB-11] [DB-13] [BE-AUTH-03] [BE-AUTH-09]
-- Security fix. `profiles.pin_hash` and `students.pin_hash` were readable by role
-- `authenticated`: a guardian could read the argon2id hashes of every adult in its
-- family (and of its children), a student its own. A 4-6 digit PIN has at most
-- 1,111,000 values, so an offline brute force of a leaked hash is feasible and
-- skips the lockout (BE-AUTH-05/10).
--
-- Same approach as DB-15 (20261201202355_server_only_columns.sql): row policies
-- cannot hide single columns, so the table-level SELECT/INSERT/UPDATE privileges
-- of `authenticated` are replaced by column privileges that leave out `pin_hash`.
-- The API reads and writes the hashes only through the service role in
-- apps/api/src/modules/auth/privileged (filtered by family_id, DB-04).
--
-- `has_pin` (generated, stored) keeps the "is a PIN set" flag readable for
-- `GET /v1/me` and the students list without exposing the hash.
--
-- Fail-closed: a column added later to profiles or students is not visible to
-- `authenticated` until a migration grants it explicitly.
-- =============================================================================

alter table profiles add column has_pin boolean not null generated always as (pin_hash is not null) stored;
alter table students add column has_pin boolean not null generated always as (pin_hash is not null) stored;

-- profiles
revoke select, insert, update on profiles from authenticated;
grant select (id, auth_user_id, family_id, role, display_name, email, locale, is_family_owner,
              created_at, updated_at, has_pin)
  on profiles to authenticated;
grant insert (id, auth_user_id, family_id, role, display_name, email, locale, is_family_owner,
              created_at, updated_at)
  on profiles to authenticated;
grant update (auth_user_id, family_id, role, display_name, email, locale, is_family_owner, updated_at)
  on profiles to authenticated;

-- students
revoke select, insert, update on students from authenticated;
grant select (id, family_id, display_name, birth_date, grade, level, school_id, primary_language,
              interests, preferences, avatar, weekly_goal_minutes, max_notifications_per_day,
              created_at, updated_at, has_pin)
  on students to authenticated;
grant insert (id, family_id, display_name, birth_date, grade, level, school_id, primary_language,
              interests, preferences, avatar, weekly_goal_minutes, max_notifications_per_day,
              created_at, updated_at)
  on students to authenticated;
grant update (family_id, display_name, birth_date, grade, level, school_id, primary_language,
              interests, preferences, avatar, weekly_goal_minutes, max_notifications_per_day, updated_at)
  on students to authenticated;
