-- =============================================================================
-- Persistent request limits [BE-X-07, BE-X-08, BE-AUTH-05, BE-AUTH-10; DB-13, DB-23]
-- Follow-up to the PR #8 review: the API runs on ≥ 2 machines (specs/backend.md §1),
-- so rate-limit windows and idempotency keys kept in process memory were per machine
-- and lost on every restart (including the guardian PIN-change counter).
--
--   * api_rate_limits: fixed-window counters. Only a SHA-256 of `bucket:subject` is
--     stored (the subject is a user id or a client IP), so the table holds no family
--     data and has no family_id. Expired windows are purged by `retention.purge`.
--   * api_idempotency_keys: stored responses for `Idempotency-Key` replays. A response
--     can hold family data, so each row cascades with its family, student and auth user.
--     Rows live 24 h (5 min while the first request is in flight) and are purged by
--     `retention.purge`.
--   * pin_attempts.lockout_count / last_failed_at: consecutive lockouts, for escalating
--     lockouts (15 min, 1 h, 24 h). Reset by a correct PIN, a PIN reset, or a day with no
--     lock and no wrong PIN.
--
-- Both new tables are service-only: RLS enabled and forced, no policies, no client grants.
-- =============================================================================

create table api_rate_limits (
  key_hash  text primary key check (key_hash ~ '^[0-9a-f]{64}$'),
  count     int not null check (count >= 0),
  reset_at  timestamptz not null
);
create index on api_rate_limits (reset_at);

create table api_idempotency_keys (
  key_hash      text primary key check (key_hash ~ '^[0-9a-f]{64}$'),
  family_id     uuid references families(id) on delete cascade,
  student_id    uuid,
  auth_user_id  uuid references auth.users(id) on delete cascade,
  fingerprint   text not null,
  status        int check (status between 100 and 599),
  body          text,
  content_type  text,
  expires_at    timestamptz not null,
  created_at    timestamptz not null default now(),
  foreign key (student_id, family_id) references students(id, family_id) on delete cascade,
  check ((status is null) = (body is null))
);
create index on api_idempotency_keys (expires_at);
create index on api_idempotency_keys (family_id);
create index on api_idempotency_keys (auth_user_id);

alter table api_rate_limits enable row level security;
alter table api_rate_limits force row level security;
revoke all on api_rate_limits from authenticated, anon;
grant all on api_rate_limits to service_role;

alter table api_idempotency_keys enable row level security;
alter table api_idempotency_keys force row level security;
revoke all on api_idempotency_keys from authenticated, anon;
grant all on api_idempotency_keys to service_role;

alter table pin_attempts
  add column lockout_count  int not null default 0 check (lockout_count >= 0),
  add column last_failed_at timestamptz;
