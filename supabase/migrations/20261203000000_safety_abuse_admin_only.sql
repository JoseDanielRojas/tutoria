-- BE-SAF-02 interim rule (product owner decision 2026-12-03, pending professional review of the
-- safety protocol): `abuse` alerts are routed to platform admins only. Guardians must not read or
-- change them (or their excerpts), even through the data API. Admins read them with the service
-- role (BE-ADM), which bypasses RLS. Other categories keep the family policy from init.
drop policy guardian_all on safety_alerts;
create policy guardian_all on safety_alerts for all to authenticated
  using (app.is_guardian() and family_id = app.current_family_id() and category <> 'abuse')
  with check (app.is_guardian() and family_id = app.current_family_id() and category <> 'abuse');
