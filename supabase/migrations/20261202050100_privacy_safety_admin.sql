-- =============================================================================
-- Privacy, safety and admin support [DB-30] [DB-33] [DB-35] [BE-PRV-01..04]
-- [BE-SAF-06] [BE-ADM-01..06] [BE-AI-04]. No new tables.
--   * app_settings.retention: purge delay after a family closes (DB-30, "period
--     configurable") and lifetime of export download links (§4 Privacy: 24 h).
--   * Indexes for the guardian/admin lists and the jobs that scan them.
-- =============================================================================

insert into app_settings (key, value) values
  ('retention', '{"closedFamilyDays": 90, "exportLinkHours": 24}')
on conflict (key) do nothing;

-- GET /v1/data-requests, export/delete jobs, retention.purge (expired exports).
create index data_requests_family_created_idx on data_requests (family_id, created_at desc);
create index data_requests_kind_status_idx on data_requests (kind, status, completed_at);

-- GET /v1/safety-alerts (guardian) and the admin queue.
create index safety_alerts_family_created_idx on safety_alerts (family_id, created_at desc);
create index safety_alerts_status_created_idx on safety_alerts (status, created_at desc);

-- retention.purge: closed families.
create index families_closed_at_idx on families (closed_at) where closed_at is not null;

-- Admin usage dashboard (BE-ADM-03): range scans across families.
create index ai_usage_created_idx on ai_usage (created_at);

-- Real deletion [DB-30, DB-35]: `safety_alerts.reviewed_by` (guardian or admin profile) had
-- no delete action, so purging a family whose guardian reviewed an alert failed, and an admin
-- profile that reviewed alerts could never be removed. The reviewer reference is not needed
-- once the profile is gone. Also tie alerts to the family directly (they only cascaded through
-- the student).
alter table safety_alerts drop constraint safety_alerts_reviewed_by_fkey;
alter table safety_alerts add constraint safety_alerts_reviewed_by_fkey
  foreign key (reviewed_by) references profiles(id) on delete set null;
alter table safety_alerts add constraint safety_alerts_family_id_fkey
  foreign key (family_id) references families(id) on delete cascade;
