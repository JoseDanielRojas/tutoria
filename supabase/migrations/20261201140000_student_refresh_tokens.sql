-- =============================================================================
-- Student refresh tokens [DB-14, BE-AUTH-05, BE-AUTH-06]
-- Opaque random tokens issued with a student session on a paired device. Only the
-- SHA-256 of the token is stored. Single use: refreshing marks the row rotated and
-- issues a new one; presenting a rotated token again revokes the chain (theft
-- detection). Revoking the device revokes its tokens. Service-only: RLS enabled
-- and forced, no policies.
-- =============================================================================

create table student_refresh_tokens (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references families(id) on delete cascade,
  device_id   uuid not null references devices(id) on delete cascade,
  student_id  uuid not null,
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  rotated_at  timestamptz,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now(),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade
);
create index on student_refresh_tokens (family_id);
create index on student_refresh_tokens (device_id, student_id);

alter table student_refresh_tokens enable row level security;
alter table student_refresh_tokens force row level security;
revoke all on student_refresh_tokens from authenticated, anon;
grant all on student_refresh_tokens to service_role;
