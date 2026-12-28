-- =============================================================================
-- Guardian PIN and PIN lockouts [DB-13]
-- Spec: specs/database.md DB-13, specs/backend.md BE-AUTH-03/05/09/10.
--   * profiles.pin_hash: guardian PIN (argon2id), set only by the API.
--   * pin_attempts: wrong-PIN counters and lockouts per device + subject (student
--     or guardian). Service-only: RLS enabled and forced, no policies.
-- =============================================================================

alter table profiles add column pin_hash text;   -- argon2id, set by the API

create table pin_attempts (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null references families(id) on delete cascade,
  device_id     uuid not null references devices(id) on delete cascade,
  subject_kind  text not null check (subject_kind in ('student', 'guardian')),
  subject_id    uuid not null,                 -- students.id or profiles.id
  failed_count  int not null default 0 check (failed_count >= 0),
  locked_until  timestamptz,
  updated_at    timestamptz not null default now(),
  -- Typed copies of subject_id so deleting the student/guardian removes its rows (real deletion).
  student_id    uuid generated always as (case when subject_kind = 'student' then subject_id end) stored,
  profile_id    uuid generated always as (case when subject_kind = 'guardian' then subject_id end) stored,
  unique (device_id, subject_kind, subject_id),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade,
  foreign key (profile_id) references profiles(id) on delete cascade
);
create index on pin_attempts (family_id);
create index on pin_attempts (subject_id);

create trigger pin_attempts_touch before update on pin_attempts
  for each row execute function app.touch_updated_at();

-- Service-only [DB-02, DB-13]: no policies, and no table privileges for client roles.
alter table pin_attempts enable row level security;
alter table pin_attempts force row level security;
revoke all on pin_attempts from authenticated, anon;
grant all on pin_attempts to service_role;
