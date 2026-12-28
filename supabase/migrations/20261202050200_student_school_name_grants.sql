-- =============================================================================
-- Grant students.school_name to `authenticated` [DB-17] [DB-16]
-- 20261202050000_pin_hash_server_only replaced the table-level privileges on
-- `students` with explicit column grants (fail-closed), written before
-- `school_name` (20261201150000) existed in this branch. Guardians read and write
-- the free-text school like the other profile fields (BE-AUTH-02); RLS still
-- decides the rows.
-- =============================================================================

grant select (school_name), insert (school_name), update (school_name)
  on students to authenticated;
