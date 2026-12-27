# M06 Assessments: frontend

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José), Jose (approves, per specs/README.md)
Scope refs: ALCANCE §3 (M6 Evaluaciones), §7.5, §13 AC «evaluación de una pregunta por pantalla con resultados por pilar» · System spec refs: FE-ASM-01..04, FE-ANS-*, X01-R11/AC08 (no avatar in assessments), BE-GRD-01..07, BE-ENG-02, BE-TUT-05
Backend contract: JoseDanielRojas/tutoria#16 (`packages/contracts/src/assessments`)
Design refs: `DESIGN.md`, `specs/features/M06-assessments/mockup.html`
Builds on: M05 (formula renderer, dock rules), M05b (answer controls), M03 (photo upload)

> **Slice:** the **frontend** of practice and mock-exam assessments in `apps/app`: start, one question per screen, per-question feedback (practice), timer and submit (mock exam), and results per pillar.

---

## Problem and goal

After a class, the student needs to check what they learned, and before a school exam they need a realistic rehearsal. The backend builds the assessment (5-10 mixed questions, at least one per pillar), grades it and updates mastery; the app has to present it one question at a time, keep every answer safe, and end with results the student understands and can act on.

**Success:** a student completes a practice with feedback after each question, or a timed mock exam with results at the end, on phone, tablet or computer; leaving and coming back loses nothing; the results say which pillars are mastered and which to reinforce, and offer the next step.

## Users and scenarios

1. **Practice after class.** Sofía taps «Hacer la evaluación» at the end of her class. She answers 8 questions; after each she sees «¡Correcto!» or «Casi», the explanation and, after a mistake, the correct answer.
2. **Mock exam.** Mateo has a math exam on Thursday. On the topic page he taps «Simulacro», turns on «Con tiempo» (30 min) and starts. He skips question 5, comes back to it from the question map, changes answer 2, and submits with 1 question unanswered after confirming.
3. **Time runs out.** The timer reaches 0: the exam is submitted with what was saved, and Mateo sees his results.
4. **Leave and return.** Sofía closes the app in the middle of a practice; when she reopens it she continues at the first unanswered question.
5. **Results.** Mateo sees 75/100, pillar 1 «Dominado», pillar 3 «Para reforzar», reviews question 3 with the correct answer and taps «Repasar «Comparar»».

## Requirements

| ID | Requirement (EARS) | Priority |
|---|---|---|
| M06-R01 | The app shall start an assessment with `POST /v1/assessments {studentId, topicId, mode, eventId?, timeLimitSeconds?}` from: «Hacer la evaluación» (M05-R17, `practice`), «Practicar» on the topic page (`practice`) and «Simulacro» on the topic page when an exam is near (`mock_exam` with the exam's `eventId`). | Must |
| M06-R02 | Before starting, a start screen shall show the topic cover, the mode, the number of questions and an estimated duration, and, when `unprepared`, a calm note that some pillars still need reinforcement (the student may continue). For `mock_exam` the student may turn on «Con tiempo» and pick 15, 30 or 45 minutes (off by default). | Must |
| M06-R03 | Questions shall be shown **one per screen** with «Pregunta n de m» and a progress bar (FE-ASM-01), rendering `stem` as Markdown + KaTeX (M05 renderer), with the answer control for its `type` from M05/M05b. `TutorAvatar` is never rendered in M06 (X01-AC08). | Must |
| M06-R04 | Each answer shall be saved when sent with `PUT /v1/assessments/:id/answers/:questionId {input}` (FE-ASM-04). The app maps the M05/M05b control output to `AnswerInput` (no `questionId`; photo answers upload with `purpose: 'answer_photo'`). A failed save keeps the answer and retries; the student cannot leave the question as answered until the save succeeds. | Must |
| M06-R05 | **Practice:** after the save, the app shall show the `ItemResult` on the same screen: «¡Correcto!» or «Casi», the `feedback`, the step comments for procedures and photos, and, **after a wrong or partial answer, the correct answer** (see *Dependencies*), then «Siguiente». A practice answer cannot be changed once sent. | Must |
| M06-R06 | **Mock exam:** no result after each answer; a question map shows answered, unanswered and current questions and lets the student go to any question; answers can be changed until submit (the API allows it). | Must |
| M06-R07 | **Timer:** when `deadlineAt` is set, a countdown (mm:ss, tabular figures) shall be shown and computed from `deadlineAt` with the server clock offset (from the `Date` header), not the device clock alone. At 5 minutes and 1 minute left it shows a calm notice. At 0 the app submits with what was saved. | Must |
| M06-R08 | **Submit** (`POST /v1/assessments/:id/submit`): a confirmation lists the unanswered questions and says they count as not done; practice submits automatically after the last question. | Must |
| M06-R09 | **Results** (FE-ASM-03): the score (0-100) and «n de m bien», each pillar with its `masteryStatus` as a word and an icon (mastered ✓, in progress, to reinforce; never color alone), a per-question review (the question, the student's answer, the result, the feedback and the correct answer), and next steps: «Repasar «<pillar>»» for the first pillar to reinforce (opens a class on that topic), «Otra práctica», «Terminar». | Must |
| M06-R10 | **Resume:** when the student returns to an open assessment, the app shall rebuild it from `GET /v1/assessments/:id` and continue at the first unanswered question (practice) or the last viewed one (mock exam). Until the backend lets the app find an open assessment (see *Dependencies*), the app keeps the open assessment id per student and topic on the device. | Must |
| M06-R11 | Closing an assessment («✕») shall ask for confirmation in a mock exam («Tu avance queda guardado») and leave without submitting; the timer keeps running on the server. | Must |
| M06-R12 | Errors: a save after the deadline shows «Se acabó el tiempo» and goes to submit; `CONSENT_REQUIRED`, `UNAUTHORIZED`, `DEVICE_REVOKED` and `RATE_LIMITED` go through the central client; offline keeps the answer with «Reintentar». | Must |
| M06-R13 | Accessibility: «Pregunta n de m» and the timer are announced (the timer only at the notices, not every second); the question map cells announce number and state; all controls as in M05b-R11. Text from i18n («tú»). | Must |
| M06-R14 | The app shall never log or send to Sentry stems, options, answers, feedback or correct answers; only ids, counts, scores and statuses (M01-R18). | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| M06-AC01 | Given a practice with 8 questions, when the student answers question 3 wrong, then the screen shows «Casi», the feedback and the correct answer, and «Siguiente» goes to question 4 (scope §13). | component (mock API) |
| M06-AC02 | Given a mock exam, when the student answers, then no result is shown, the map marks the question answered, and going back allows changing the answer (a second `PUT`). | component |
| M06-AC03 | Given a mock exam with `deadlineAt` in 10 s and a device clock 2 minutes fast, then the countdown uses the server offset and the app submits at 0. | unit (timer) + component (fake timers) |
| M06-AC04 | Given 2 unanswered questions, when the student taps «Entregar», then the confirmation lists questions 5 and 7. | component |
| M06-AC05 | Given a graded assessment, then results show the score, each pillar with a word and an icon, and the per-question review with the correct answers. | component |
| M06-AC06 | Given an open practice, when the app restarts, then it opens at the first unanswered question with previous answers kept. | component (mock API) |
| M06-AC07 | Given any M06 screen, then `TutorAvatar` is not rendered. | component |
| M06-AC08 | Given a photo answer, then the upload uses `answer_photo` and the save sends `{kind:'photo', uploadId}` without `questionId`. | integration (mock API) |
| M06-AC09 | Given any M06 flow, then no log event contains stems, answers, feedback or correct answers. | unit (logger scrubbing) |

## Out of scope

- Where the «Simulacro» button appears and which exam it uses (topic page FE-STU-02 and the planner, M08): M06 receives `eventId` from the caller.
- Guardian views of results (M11 dashboard).
- Badges and streaks for assessments (FE-STU-03, M08).
- Re-taking a single question of a submitted assessment.

## Dependencies (Developer B)

Delivered in JoseDanielRojas/tutoria#16 (not merged yet):
- [x] `POST /v1/assessments`, `GET /v1/assessments/:id`, `PUT /v1/assessments/:id/answers/:questionId`, `POST /v1/assessments/:id/submit`; `Assessment`, `AssessmentItem`, `ItemResult`, `PillarResult`, `AnswerInput`; mock answers can change until submit; 30 s grace after the deadline.

Requested (contract changes, reviewed by both developers):
- [ ] **Correct answer after answering** (M06-R05, R09; product decision B): an optional `correctAnswer` in `ItemResult`, only present once the student has answered (practice) or after submit (mock exam). Proposed shape by kind: `{ optionIds }` for choice, `{ blanks }` for fill, `{ itemIds }` for ordering, `{ pairs }` for matching, `{ text }` (a model answer) for open, procedure and photo answers. The same field in the tutor's `grading.result` would let M05 show it too.
- [ ] **Find an open assessment** (M06-R10, cross-device resume): `POST /v1/assessments` returns the open one for the same student, topic and mode (like `POST /v1/sessions`), or `GET /v1/students/:id/assessments?status=in_progress`.
- [ ] `blankKinds` (requested in M05b) also in `AssessmentQuestion`.

## Decisions

- **The correct answer is shown after answering**, never before (product decision B, 2026-12-14). Practice: right after the answer. Mock exam: in the results review.
- **The student chooses the mock-exam timer** (off by default; 15, 30 or 45 min) (product decision, 2026-12-14).
- **Mock exam answers can be changed until submit**, with a question map (Developer A's call, allowed by the API).
- **Practice submits by itself after the last question**; the results screen follows (Developer A's call).

## Open questions

- Pedagogy, for Jose: confirm decision B (show the correct answer after a mistake) and whether primary level should see «Casi» with the answer, or only a hint first.
- Timer options (15/30/45 min) for secondary and advanced levels: for Jose.
