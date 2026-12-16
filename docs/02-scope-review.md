# Review of the scope document (TutorIA_Documento_de_alcance, 2026-11-30)

The scope document is strong: clear MVP, concrete acceptance criteria, privacy treated as a requirement, and a realistic view of the Cloud Campus risk. These suggestions are meant to make it cheaper to build and easier to test. Each one is reflected in the specs in this repo; reject any of them and I will revert the related spec.

## A. Product and pedagogy

1. **Pillars = learning objectives.** Section 7.2 introduces "pilares" (3-6 per topic) and section 9 has `LearningObjective`. Make them the same thing. Then session progress, mastery, coverage and the parent dashboard all count the same unit, and "Cubrimiento" is simply: objectives seen / assessed / mastered per subject.
2. **"The LLM proposes, the engine decides."** The pillar cycle (diagnose, explain, verify, change approach up to 3 times, guided practice, independent practice) should be a deterministic state machine in `packages/engine`, not a behaviour we hope the prompt follows. The engine tells Claude which step and which approach comes next; Claude writes the words and builds the question. This makes acceptance criteria such as "after 3 failed approaches the pillar is marked to reinforce and the guardian is notified" unit-testable.
3. **Grade deterministically whenever possible.** Single/multiple choice, true/false, fill-in, ordering and matching are graded by rules; arithmetic and algebra by mathjs. Claude grades only open answers, procedures and photo answers (with a rubric). Cheaper, faster, and the correct answer never needs to leave the server.
4. **Specify the mastery formula** (section 6.1 says "0-100, weighted by difficulty and time"). Proposed v1 in specs/backend.md BE-ENG-01: Elo-style update per evidence, weighted by difficulty and source, FSRS for review dates, and the scope's own rule for "dominado" (≥ 80% in 2 assessments ≥ 2 days apart). Thresholds live in `app_settings`, so they can be tuned without deploys.
5. **Clarify the "do not give homework answers" rule.** A student can photograph homework and ask for the answer. Proposed rule: if the input looks like an assignment due in the calendar or the student asks for the final answer, the tutor switches to guided mode and never states the final result; it can state it only after the student has produced their own answer.

## B. Data model

6. **Two-level curriculum.** In section 9, `Subject`/`LearningObjective` look global, but they are built from each family's photos. If they are global, one family's material shapes another family's curriculum, which is a privacy and quality problem. Proposed: a global, admin-managed reference curriculum (`template_topics`, `template_objectives`, optional MEP alignment) and **per-student** `topics` and `learning_objectives` that may link to the template.
7. **Events shared by siblings.** Two siblings in the same school often share an event (holiday, school meeting). `school_events` belong to the family, and `school_event_students` targets them.
8. **Multi-page material.** One upload usually has several photos (a chapter). `materials` + `material_pages`.
9. **Answer keys in a separate table that only the server can read** (`question_keys`). This enforces "the correct answer never reaches the app" at the database level, not just in code.
10. **Missing entities added:** devices (student mode), push tokens, misconceptions as stable tags, achievements, mastery history (for the "avance" chart), safety alerts, data export/deletion requests, app settings. Second guardian per family is supported (several `profiles` per family).

## C. Integrations

11. **Email: start with a forwarding inbox, not Gmail API.** Gmail read access is a restricted scope and requires Google verification plus a yearly third-party security assessment (time and money). Alternative for Phase 2: each family gets `familia-xxxx@in.tutoria.app` and creates a filter in Gmail/Outlook to auto-forward only school senders. No OAuth, no restricted scopes, works with any provider, and only school emails ever reach us (better privacy). Keep Gmail/Graph as a later option. The schema supports both (`email_provider = forwarding | gmail | outlook`).
12. **Calendar file import:** iCal + CSV template in Phase 1; Excel and PDF parsing later (PDF schedules can go through the same Claude extraction pipeline as photos, with confirmation).

## D. Scope and phasing

13. **One app for phone, tablet and web** (see 01-stack-recommendation.md). Saves building the tutoring screen twice.
14. **MVP trims to consider:** drag-to-order/matching answers could be Phase 1.5; the admin panel in Phase 1 can be read-only (families, usage, safety alerts) plus budget edits.
15. **Evals are part of "done".** Every prompt change runs the eval suite in CI; add per-subject golden sets for primary and secondary as the acceptance criteria already require.

## E. Open questions to close in Phase 0 (in addition to section 14 of the scope)

- Minimum age to use the app without an adult present (drives the PIN/device design).
- Who receives reminders by default: proposal is student for "daily session", guardian for "exam upcoming" and "new notice".
- Text and resources for the safety protocol (PANI lines) reviewed by a professional.
  - Interim (product owner, 2026-12-03): `abuse` alerts go to platform admins only, never to the guardian (BE-SAF-02). The professional must confirm or replace this, say who handles those cases and when to report to PANI, and decide whether guardians may read the conversation of an `abuse` case (BE-SAF-05).
- Monthly AI budget per family for the pilot (sets `families.ai_monthly_budget_usd`).
- Pilot grades and subjects (to load reference curriculum and write evals).
- Retention after account closure (90 days proposed in scope; schema has `families.closed_at`).
