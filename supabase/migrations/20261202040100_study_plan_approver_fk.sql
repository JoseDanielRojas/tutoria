-- =============================================================================
-- [DB-35] [BE-PLN-06] Family deletion with an approved plan.
-- study_plans.approved_by referenced profiles(id) with NO ACTION. Deleting a family
-- cascades to profiles directly but to study_plans only through students, so the
-- profile delete was checked before the plan was gone and the whole family delete
-- failed once a guardian had approved a plan. The approver is history, not
-- ownership: set it to null when that guardian's profile is deleted.
-- =============================================================================
alter table study_plans drop constraint study_plans_approved_by_fkey;
alter table study_plans
  add constraint study_plans_approved_by_fkey
  foreign key (approved_by) references profiles(id) on delete set null;
