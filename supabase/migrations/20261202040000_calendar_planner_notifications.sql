-- =============================================================================
-- M2 calendar imports, M8 planner and M10 notifications support
-- [BE-CAL-02] [BE-CAL-04] [BE-PLN-05] [BE-NOT-02] [BE-NOT-03] [DB-01] [DB-02] [DB-05]
-- The init migration is not edited.
--
-- 1. calendar_imports: preview of an uploaded .ics/.csv file before the guardian
--    confirms it (BE-CAL-04). Guardian-only (like calendar_connections); rows
--    expire after 24 h and cascade with the family.
-- 2. school_events.topic_labels: evaluated topics ("temas") that did not match a
--    student topic yet, kept as text so they are not lost (BE-CAL-02 `topics`).
-- 3. notification_preferences: students read and edit their own preferences
--    (endpoint role G,S in specs/backend.md §4, "editable per recipient").
-- 4. Indexes for the dispatcher's per-recipient daily counts (BE-NOT-03) and
--    the planner's exam lookup.
-- =============================================================================

-- 1. calendar_imports
create table calendar_imports (
  id             uuid primary key default gen_random_uuid(),
  family_id      uuid not null references families(id) on delete cascade,
  format         text not null check (format in ('ics', 'csv')),
  label          text not null,
  items          jsonb not null default '[]',   -- normalized events (UTC), never file content
  errors         jsonb not null default '[]',   -- ImportIssue[] (row + code only)
  warnings       jsonb not null default '[]',
  status         text not null default 'preview' check (status in ('preview', 'confirmed')),
  connection_id  uuid references calendar_connections(id) on delete set null,
  created_by     uuid not null references profiles(id) on delete cascade,
  created_at     timestamptz not null default now(),
  expires_at     timestamptz not null default now() + interval '24 hours',
  confirmed_at   timestamptz
);
create index on calendar_imports (family_id, created_at);

alter table calendar_imports enable row level security;
alter table calendar_imports force row level security;
create policy guardian_all on calendar_imports for all to authenticated
  using (app.is_guardian() and family_id = app.current_family_id())
  with check (app.is_guardian() and family_id = app.current_family_id());
grant select, insert, update, delete on calendar_imports to authenticated;
grant all on calendar_imports to service_role;
revoke all on calendar_imports from anon;

-- 2. Unmatched evaluated topics
alter table school_events add column topic_labels text[] not null default '{}';

-- 3. Students manage their own notification preferences
create policy student_own on notification_preferences for all to authenticated
  using (app.is_student() and recipient_student_id = app.current_student_id())
  with check (app.is_student() and family_id = app.current_family_id()
              and recipient_student_id = app.current_student_id());

-- 4. Indexes
create index on notifications (recipient_profile_id, sent_at);
create index on notifications (recipient_student_id, sent_at);
create index on school_events (family_id, type, starts_at);
