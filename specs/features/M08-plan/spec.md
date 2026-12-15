# M08 Study plan: frontend

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José), Jose (approves, per specs/README.md)
Scope refs: ALCANCE §3 (M8 Plan de estudio), §13 AC «plan semanal aprobado o movido por el encargado» · System spec refs: FE-PLN-01, FE-STU-01 (today's tasks), FE-STU-03 (streak, weekly goal), BE-PLN-01..06
Backend contract: JoseDanielRojas/tutoria#18 (`packages/contracts/src/planner`), JoseDanielRojas/tutoria#16 (`SubjectProgress.streakDays`, `weeklyMinutes`, `weeklyGoalMinutes`)
Design refs: `DESIGN.md`, `specs/features/X01-frankie-brand/`, `specs/features/M08-plan/mockup.html`

> **Slice:** the guardian's weekly plan (review, approve, move, skip, **assign study**, study hours) and the student's plan (today's tasks, the week, streak and weekly goal). Calendar and exam import are M09; guardian reports are M11.

---

## Problem and goal

Frankie proposes a weekly plan from the student's availability, exams and mastery. Guardians need to trust it and stay in charge: see it, approve it, adjust it, and **assign study themselves** (product priority: the guardian app centers on assigning study, seeing progress and seeing content). Students need to know what to do today and start it in one tap.

**Success:** a guardian approves or adjusts a week in under a minute and assigns a concrete task in a few taps; a student opens «Mi plan», sees today's tasks first and starts one; tasks the guardian assigned cannot be moved or skipped by the student.

## Users and scenarios

1. **Approve.** On Sunday night Ana opens Plan, sees «Plan propuesto por Frankie» for Sofía and taps «Aprobar».
2. **Adjust.** Sofía has a game on Tuesday; Ana moves the Tuesday lesson to Wednesday («Mover») or drags it on the tablet.
3. **Assign study.** Ana wants extra decimals practice: «＋ Asignar estudio» → Sofía, Matemáticas · Decimales, Práctica, Tue 4:30 pm, 20 min → «Asignar».
4. **Warning.** «Examen de Matemáticas el jueves. No hay horario libre el miércoles: agregue uno o asigne una práctica.»
5. **Student.** Sofía opens «Mi plan»: 82 of 120 minutes this week, 5 days in a row, today's practice «La asignó tu encargado» → taps it → the practice starts.

## Requirements

| ID | Requirement (EARS) | Priority |
|---|---|---|
| M08-R01 | **Guardian Plan tab** (FE-PLN-01): per student (switcher when > 1), a week strip (Mon-Sun, family timezone, dot on days with tasks) with previous/next week, and the week's tasks grouped by day from `GET /v1/students/:id/plan?week`. Each task shows kind (icon + word), topic, time, duration and status (pending, ✓ hecha, saltada). | Must |
| M08-R02 | When the plan is `proposed`, a banner «Plan propuesto por Frankie» with «Aprobar» (`POST /v1/plans/:id/approve`); when no plan exists, «Crear plan de la semana» (`POST /v1/students/:id/plan/generate`). «Volver a proponer» regenerates a proposed plan after a confirmation that says moved tasks are replaced and assigned ones are kept (see *Dependencies*). | Must |
| M08-R03 | Planner warnings (`NO_SLOT_BEFORE_EXAM`, `NO_SLOT_FOR_MOCK_EXAM`) shall show as plain sentences with two actions: «Agregar horario» (M08-R07) and «Asignar estudio» (M08-R05, prefilled with the exam's subject). | Must |
| M08-R04 | **Task actions** (guardian): a sheet with «Mover a otro día u hora» (date and time pickers; `PATCH /v1/study-tasks/:id` `move`), «Saltar esta tarea» (`skip`, with undo for 5 s before sending) and «Ver el tema». On tablet and web, a pending task can be dragged to another day; it keeps its time if free, otherwise the sheet opens on that day. API errors (outside availability, quiet hours, superseded plan) show a sentence and leave the task where it was. | Must |
| M08-R05 | **Assign study** (product decision A, a concrete task): «＋ Asignar estudio» opens a form: student, subject → topic (from the student's material, M03), optionally one pillar, kind (Clase, Práctica, Repaso, Simulacro), date, time and duration (10/20/30 min; Simulacro 30/45/60). The form shows whether the time is inside the student's study hours; outside them it warns («Fuera de su horario de estudio») but allows it; quiet hours are not selectable. Submits to the new endpoint (see *Dependencies*). | Must |
| M08-R06 | Tasks the guardian assigned show «Asignada por usted» (guardian) and «La asignó tu encargado» (student), and the planner never moves or removes them. | Must |
| M08-R07 | **Study hours** (availability): per student, each weekday with zero or more ranges (start-end, 15-minute steps), add/remove ranges, a weekly total («Unas 8 horas por semana»), «Guardar» (`PUT /v1/students/:id/availability`). Overlapping or empty ranges are blocked with a sentence. | Must |
| M08-R08 | **Student «Mi plan»** (FE-NAV-03 tab Plan): the weekly-goal ring («82 de 120 min», from `weeklyMinutes` / `weeklyGoalMinutes`) and the streak («🔥 5 días seguidos», `streakDays`); then today's tasks, then the rest of the week. No leaderboards, no punishment copy when the streak resets («¡Empecemos una nueva racha!»), no counters that push for more time (FE-STU-03). | Must |
| M08-R09 | **Student task permissions** (product decision): the student can move Frankie's pending tasks (same sheet, without «Saltar»), and cannot move or skip guardian-assigned tasks; the app hides those actions and the server enforces it (see *Dependencies*). | Must |
| M08-R10 | **Starting a task:** tapping a pending task of today (or late) opens it: `lesson` and `review` → the session for its topic (M05), `practice` → a practice assessment (M06), `mock_exam` → a mock exam (M06), passing the task id (see *Dependencies*). Future tasks open their topic page. | Must |
| M08-R11 | **Hoy** (FE-STU-01, X01-R08): «Para hoy» lists today's pending tasks from the plan with «Empezar»; the main mission card uses the first one. | Must |
| M08-R12 | Plan data shall refresh after approve, generate, move, skip, assign, availability changes, a `plan_updated` notification, a finished session or a submitted assessment. | Must |
| M08-R13 | Loading, empty («Todavía no hay plan para esta semana»), error and offline states; i18n («usted» for guardians, «tú» for students); dates and times in the family timezone; targets ≥ 44 pt / 48 dp; drag has a non-drag alternative (the sheet). | Must |
| M08-R14 | The app shall not log topic titles; only ids, kinds and statuses (M01-R18). | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| M08-AC01 | Given a proposed plan, when the guardian taps «Aprobar», then the banner disappears and the plan reads as approved. | component (mock API) |
| M08-AC02 | Given a pending task, when the guardian moves it to Wednesday 5:00 pm, then the old slot is gone and the task shows on Wednesday; given the API answers outside availability, then a sentence shows and the task stays. | component |
| M08-AC03 | Given the assign form with Sofía, Decimales, Práctica, Tue 4:30 pm, 20 min, when «Asignar» is tapped, then the request carries those values and the task shows «Asignada por usted». | component |
| M08-AC04 | Given a time outside study hours, then the form warns and still allows it; given quiet hours, then those times cannot be chosen. | unit (time rules) + component |
| M08-AC05 | Given a student and a guardian-assigned task, then no move or skip action is offered; given a Frankie task, then «Mover» is offered and «Saltar» is not. | component |
| M08-AC06 | Given today's practice task, when the student taps it, then a practice assessment starts for its topic with the task id. | component |
| M08-AC07 | Given `streakDays` 0 after a break, then the copy is encouraging and no loss wording appears. | component |
| M08-AC08 | Given overlapping availability ranges, then «Guardar» is blocked with a sentence. | unit + component |
| M08-AC09 | Given a screen reader, then each task reads kind, topic, time, duration and status, and the ring reads «82 de 120 minutos de tu meta». | component (a11y) |

## Out of scope

- Calendar, exam import and the exam countdown source (M09, FE-CAL-01/02).
- Badges (FE-STU-03 second half): no contract yet.
- «Que Frankie lo acomode» (assign a topic and let the planner choose the time: option B), possible later.
- Guardian reports (M11).

## Dependencies (Developer B)

Delivered in JoseDanielRojas/tutoria#18 (not merged yet): plan, generate, approve, task update, availability. In #16: streak and weekly minutes.

Requested (contract change, reviewed by both developers):
- [ ] **Assign a task:** `POST /v1/students/:id/study-tasks` (guardian) `{ kind, topicId, objectiveId?, scheduledFor, durationMinutes }` → `StudyTask`; creates the week's plan if none exists; allowed outside availability but never in quiet hours.
- [ ] **Who created the task:** `StudyTask.source: 'planner' | 'guardian'`.
- [ ] **Keep assigned tasks:** regenerating or replacing a plan carries over `guardian` tasks (today `generate` supersedes the plan with all its tasks).
- [ ] **Student limits:** `PATCH /v1/study-tasks/:id` refuses `skip` from a student, and `move` from a student on a `guardian` task.
- [ ] **Link a task to what it starts:** an optional `studyTaskId` when creating a session or an assessment, so the task gets `sessionId` / `assessmentId` and turns `done` when finished (today «done» is only manual).
- [ ] **Weekly goal:** where `weeklyGoalMinutes` comes from (availability total? a setting?) and whether the guardian can edit it.

## Decisions

- **Assigning study = a concrete task** chosen by the guardian (product decision A, 2026-12-14).
- **The student can move Frankie's tasks, but cannot skip any or move the guardian's** (product decision, 2026-12-14).
- **Assigning outside study hours is allowed with a warning, never in quiet hours** (Developer A's proposal; not objected).
- **Badges left out** until there is a contract (Developer A's call).

## Open questions

- Copy (warnings, streak reset, assigned tags) and tone: for Jose.
- Should the guardian be notified when the student moves a task? (Proposed: yes, in the weekly summary, not as a push.)
