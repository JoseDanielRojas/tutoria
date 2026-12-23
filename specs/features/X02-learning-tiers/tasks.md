# X02 Learning tiers: tasks

Each task is one PR. **[A]** Developer A, **[B]** Developer B, **[A+B]** contract change reviewed by both. Nothing starts before `spec.md` is approved.

## Phase 0: decide and prepare

- [ ] 0.1 Jose answers the open questions in `spec.md` (allowance, budget, what counts as live, review, shared tables, pilot topics).
- [ ] 0.2 Agree on the pilot curriculum in `pilot-curriculum.md` (3.º grado, 3 topics, 12 objectives), have a teacher check it against the MEP program, and load it. Content work, not code.
- [ ] 0.3 [B] Curriculum edits keep objective ids — covers X02-R30, X02-AC12, test: `admin.int.test.ts`

## Phase 1: shared question bank

The first saving, with no change for the student.

- [ ] 1.1 [B] Migration: `bank_questions`, `bank_question_keys`, `questions.bank_question_id`, `ai_usage.tier` — covers X02-R04, R19, R22, R32, X02-AC10, test: `supabase/tests/rls_isolation.sql`
- [ ] 1.2 [B] AI task that writes questions from an official objective, with checks and evals — covers X02-R20, R23, X02-AC08, test: `bank-questions.test.ts` (evals cost money: ask first)
- [ ] 1.3 [B] Assessments take questions from the bank — covers X02-R21, R22, R29, X02-AC07, X02-AC09, test: `assessments.int.test.ts`
- [ ] 1.4 [A+B] Contract: report a question or a lesson; admin bank endpoints — covers X02-R24, R25, test: schema tests
- [ ] 1.5 [B] Reports, counters and automatic retirement — covers X02-R25..R27, X02-AC11, test: `content-reports.int.test.ts`
- [ ] 1.6 [A] «Hay algo mal» on a question's feedback — covers X02-R25, R33, test: component
- [ ] 1.7 [A] Admin screen: review bank content — covers X02-R24, test: component
- [ ] 1.8 [B] Fill job with an estimate and a confirmation — covers X02-R28, test: integration. Then run it for the pilot topics after Jose confirms the cost.

## Phase 2: guided class

- [ ] 2.1 [A+B] Contract: session `mode` — covers X02-R01, test: schema tests
- [ ] 2.2 [B] Migration: `lesson_blocks`, `tutoring_sessions.mode` — covers X02-R17, R19, test: `rls_isolation.sql`
- [ ] 2.3 [B] Turn pipeline takes its content from lesson blocks — covers X02-R03, R13, R16, X02-AC01, test: `turns.int.test.ts`
- [ ] 2.4 [B] Doubts answered by the AI with a limit; safety in every tier — covers X02-R15, R31, X02-AC14, test: integration
- [ ] 2.5 [B] Lesson writing task, checks and evals; fill the 3 pilot topics — covers X02-R14, R16, R17, R20, R23, test: `lesson-blocks.test.ts`
- [ ] 2.6 [A] Session screen in guided mode: invitation, doubts, report — covers X02-R13..R15, test: component
- [ ] 2.7 Try the 3 topics with a few families and decide whether to write more.

## Phase 3: live classes with an allowance

- [ ] 3.1 [B] Migration: `live_class_usage` — covers X02-R05, R06, R12, test: `rls_isolation.sql`
- [ ] 3.2 [A+B] Contract: allowance, `go-live`, `LIVE_CLASSES_EXHAUSTED` — covers X02-R05, R09, R18, test: schema tests
- [ ] 3.3 [B] Reserve, count and release live classes; budget rule — covers X02-R05..R08, R11, R12, X02-AC02..AC06, test: `live-classes.int.test.ts`
- [ ] 3.4 [A] Topic page: guided first, live as a choice, none left — covers X02-R02, R09, X02-AC13, test: component
- [ ] 3.5 [A+B] Go live inside a guided class — covers X02-R18, X02-AC15, test: integration + component
- [ ] 3.6 [A] Guardian panel: live classes used and left — covers X02-R10, test: component

## Phase 4: measure and adjust

- [ ] 4.1 [B] Report of cost per tier and per active student, and share of linked topics — covers X02-R04, test: integration
- [ ] 4.2 With one month of data, Jose confirms the allowance, the budget and the plans.

## In parallel: X03, spoken live class

- [ ] A throwaway trial of the call in the Frankie Lab (scripted answers, browser speech recognition, device voice, adults only), to learn if the rhythm feels natural.
- [ ] Write the X03 spec with what the trial teaches.
