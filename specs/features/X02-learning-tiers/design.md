# X02 Learning tiers: design

Status: Draft. Backend, database, engine and contract parts are **proposals for Developer B**; nothing here is implemented.

## Main idea

The engine already decides what comes next and returns a directive: objective, step, approach, hint level and question purpose (BE-ENG-18). Today the tutor model turns that directive into words. X02 puts a **content source** in between:

```
student input ─▶ grade ─▶ engine.step() ─▶ directive
                                             │
                          mode = live ───────┼──────▶ tutor model (as today)
                                             │
                          mode = guided ─────┴──────▶ lesson block for the directive
                                                        ├─ found: send it
                                                        ├─ missing: AI writes it from the official
                                                        │           objective, checks, saves, sends
                                                        └─ the student has a doubt: one AI turn
```

Both paths send the same `TutorEvent`s, so the M05 screen needs no second version.

## Contracts (reviewed by both developers)

| Change | Notes |
|---|---|
| `CreateSessionRequest.mode?: 'guided' \| 'live'` | Omitted means `guided`. If the topic has an active session, it is resumed in its own mode. |
| `TutoringSession.mode` | So the app shows the right state after a resume. |
| `POST /v1/sessions/:id/go-live` → `SessionState` | X02-R18. Same allowance check as starting a live class. |
| `GET /v1/students/:id/live-classes` → `{ allowance, used, remaining, renewsAt }` | Guardian and student. |
| `POST /v1/questions/:id/report {reason}` and `POST /v1/sessions/:id/messages/:messageId/report {reason}` | Reason is an enum; no free text. The server maps the student's copy to the bank item. |
| Error code `LIVE_CLASSES_EXHAUSTED` (409, `details.renewsAt`) | New code in `errors.ts`. |
| Admin: list, approve, correct and retire bank content; prepare and confirm a fill job | Prepare returns the estimate; confirm starts the job. |
| Admin curriculum update: objectives carry an optional `id` | Needed for X02-R30. |

## Data

New **global** tables, like `template_*`: RLS enabled and forced, no policies (service role only), covered in `supabase/tests/rls_isolation.sql`.

| Table | Content |
|---|---|
| `bank_questions` | `template_objective_id`, `type`, `difficulty`, `language`, `body` (safe for the client), `status`, `version`, `replaces_id`, counters |
| `bank_question_keys` | `answer_key`, `rubric`, `explanation`. Separate table, as DB-12 does for `question_keys`. |
| `lesson_blocks` | `template_objective_id`, `step`, `approach`, `difficulty`, `hint_level`, `language`, `text`, `blocks` (whiteboard), `bank_question_id`, `status`, `version`, counters |

New **family** tables (with `family_id`, forced RLS, isolation case, cascade on delete):

| Table | Content |
|---|---|
| `live_class_usage` | `student_id`, `session_id` (unique), `month` (first day, family timezone), `state` (`reserved`, `counted`) |
| `content_reports` | `student_id`, bank item, `reason`; unique per family and item |

Changed: `questions.bank_question_id` (nullable), `tutoring_sessions.mode`, `ai_usage.tier`.

**Allowance without races (X02-R12).** Starting a live class locks the student's row, counts this month's `reserved` + `counted` rows and inserts a `reserved` one. The third turn changes it to `counted`. A reservation whose class ended earlier, or that has been idle for 30 minutes, is released; coming back to that class reserves again, and if none is left the class continues in guided mode. A `counted` class is never checked again.

**Editing the curriculum (X02-R30).** `replaceObjectives` (apps/api `modules/admin/service.ts`) deletes and inserts all the objectives of a topic on every edit, so their ids change. Today that only clears the links of student topics; with a bank it would orphan its content. It has to update by id instead, and the bank's foreign key must be `on delete restrict`.

## AI

- A new task writes bank questions and lesson blocks. Its input type has no field for a student, a family, interests or material, so X02-R20 is enforced by the type and not only by review.
- The existing per-student question task stays for topics without an official link (X02-R29).
- Advance filling uses the Message Batches API, which costs half ([docs](https://platform.claude.com/docs/en/build-with-claude/batch-processing)). A missing block in a class uses a normal call.
- New prompts need eval cases and a passing `pnpm evals` run (CLAUDE.md). That costs money: ask first.
- `BE-AI-04` changes: at 100 % of the budget only what needs the AI is refused.

## App

- **Topic page:** «Empezar clase» (primary) and «Clase en vivo con Frankie · te quedan 5» (secondary). At 0: «Tus clases en vivo vuelven el 1 de febrero».
- **Session:** the same screen. A small label says «En vivo» in a live class. «Hablar con Frankie en vivo» sits near the help buttons.
- **Report:** a quiet «Hay algo mal» action on a question's feedback and on a lesson message.
- **Guardian:** a «Clases en vivo» row per student, used and left.
- **Admin:** bank content by objective, with status, numbers and reports.
- States: loading, offline (keeps the answer), missing content, no live classes left, budget used up. All text through `packages/i18n`.

## Cost estimate

Estimates from list prices on 2026-12-23, **not measured**. X02-R04 exists to replace them with real numbers.

| Item | Low | High | Assumption |
|---|---|---|---|
| Live class, tutor model only | USD 0.27 | USD 0.81 | 25-45 turns, prompt cache working, 4-12 open answers |
| Live class, listening and voice | USD 0.35 | USD 0.50 | 25 minutes; voice from ADR 0002 |
| **Live class, spoken** | **USD 0.62** | **USD 1.31** | sum |
| Guided class | USD 0.05 | USD 0.28 | 0-5 doubts (≈ 0.036 each), 3-6 open answers (≈ 0.016 each), content exists |
| New assessment, 8 questions | USD 0.06 | USD 0.18 | without grading |
| Assessment from the bank | USD 0.03 | USD 0.03 | 2 open answers |

**One student, one month**

| Month | Low | High |
|---|---|---|
| 20 live classes and 8 new assessments | USD 13.1 | USD 27.9 |
| 8 live, 12 guided, 8 assessments from the bank | USD 5.8 | USD 14.1 |

The budget is per **family**: with two students, the high end of the second plan (USD 28) passes USD 20.

**Filling the bank, once**

| Content | 12 objectives (pilot) | 300 objectives |
|---|---|---|
| 20 questions per objective | USD 1.5 | USD 38 |
| 10 lesson blocks per objective, text | USD 0.9 | USD 22 |
| Audio of those blocks, one voice | USD 2.4-4.8 | USD 60-120 |

Two Frankie voices double the audio, which is the largest one-time cost. A person's review time is not included. 300 objectives is a placeholder until the curriculum is loaded.

## Risks

| Risk | Answer |
|---|---|
| Prebuilt lessons feel cold | Pilot with 3 topics before writing more. Compare how many students finish the class and reach `understood` with live classes. |
| A wrong question reaches many students | Automatic checks, `candidate` status, reports, automatic retirement, and no candidates in mock exams. |
| Few topics link to the curriculum | Measure the share of linked topics; those students keep today's behaviour and cost. |
| Siblings or friends get the same questions | Accepted: it is study, not certification. Order and options are shuffled. |
| The allowance feels like a punishment | Calm copy, no prices for the student, and a full guided path that never closes. |
| Copyright of textbooks | The bank never receives text from books (X02-R20). |

## Alternatives considered

- **Limit minutes instead of classes.** Closer to the real cost, but a child would watch a clock. A class with a target length is easier to understand and to promise.
- **Everything live, with a cheaper model.** Cuts the cost of the words but not of listening and voice, and weakens the tutor.
- **Promote questions generated for families.** Fills the bank faster, but those questions can carry a child's interests, school wording or book text. Rejected for privacy and copyright.
- **Only buy a finished question set.** Possible for some subjects; it still needs the same bank, links and checks. Can be added later as another source.
