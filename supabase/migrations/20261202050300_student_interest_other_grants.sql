-- =============================================================================
-- Grant students.interest_other to `authenticated` [DB-18] [DB-16]
-- 20261202050000_pin_hash_server_only replaced the table-level privileges on
-- `students` with explicit column grants (fail-closed), written before
-- `interest_other` (20261201160000) existed in this branch. Guardians read and
-- write the free-text interest like the other profile fields (BE-AUTH-02); RLS
-- still decides the rows. `interests` was already granted.
-- =============================================================================

grant select (interest_other), insert (interest_other), update (interest_other)
  on students to authenticated;
