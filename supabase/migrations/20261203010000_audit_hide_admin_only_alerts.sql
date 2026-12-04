-- BE-SAF-02 interim rule (product owner decision 2026-12-03, pending professional review of the
-- safety protocol), BE-ADM-01: guardians read their family's audit_log, but admin activity on an
-- admin-only (`abuse`) alert must not reveal that the alert exists. The audit row is still
-- written (DB-33); guardians only see `safety_alert` rows for alerts they can see themselves.
-- The subquery runs under the guardian's own RLS on safety_alerts, so this follows that policy
-- (20261203000000) without repeating the category list.
drop policy guardian_read on audit_log;
create policy guardian_read on audit_log for select to authenticated
  using (
    app.is_guardian()
    and family_id = app.current_family_id()
    and (entity_type <> 'safety_alert' or entity_id in (select id from safety_alerts))
  );
