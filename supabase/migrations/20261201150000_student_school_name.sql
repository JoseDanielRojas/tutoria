-- =============================================================================
-- Student school: catalog search + free-text fallback [DB-17, BE-AUTH-02, BE-AUTH-13]
-- M01-R05: the add-student form picks a school from the global `schools` catalog
-- or types a name when the school is not listed.
--   * students.school_name: free-text name typed by a guardian, only when
--     school_id is null (one or the other, never both). Kept as typed so it can
--     be matched to a catalog school later (then school_id is set and the name
--     cleared).
--   * unaccent: accent-insensitive catalog search ("Liceo de Heredia" matches
--     "liceo heredia" / "Liceó"). Used only in queries, no index (small catalog).
-- =============================================================================

create extension if not exists unaccent with schema extensions;

alter table students add column school_name text;
alter table students add constraint students_school_name_length
  check (school_name is null or char_length(school_name) between 1 and 120);
alter table students add constraint students_school_id_or_name
  check (school_id is null or school_name is null);
