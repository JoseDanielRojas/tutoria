# M08 Study plan: frontend design

Companion to `spec.md`. Contracts: JoseDanielRojas/tutoria#18 (`packages/contracts/src/planner`), #16 (progress).

## Approaches considered

**What «assign study» means**
- **A. A concrete task (chosen).** Guardian picks student, topic, kind, day, time and duration. Direct control, easy to understand.
- B. Priorities: the guardian marks topics and the planner places them. Less work, but no control over when, and it can find no slot. Kept as a later «Que Frankie lo acomode».

**Student permissions**
- **Move Frankie's tasks, never skip, never touch assigned ones (chosen).**
- Student can't change anything: rigid when plans clash with real life.
- Student can do everything: assigned tasks lose their meaning.

**Week UI:** one sensible way for phones (week strip + day-grouped list + action sheet) with drag on tablet/web as an extra (FE-PLN-01).

## Screens and routes

| Screen | Route | Notes |
|---|---|---|
| Guardian Plan | `guardian/(tabs)/plan.tsx` | student switcher, week strip, banner, warnings, list, FAB |
| Task sheet | bottom sheet in the Plan screen | move, skip (undo 5 s), see topic |
| Assign study | `guardian/plan/assign.tsx` (modal) | prefill from a warning: `?studentId&subjectId&date` |
| Study hours | `guardian/plan/availability.tsx` | per student |
| Student Mi plan | `student/(tabs)/plan.tsx` | ring + streak, today, week |
| Hoy «Para hoy» | `student/(tabs)/index.tsx` | M08 feeds the X01 section |

## Data flow

| Need | Call | Query key |
|---|---|---|
| Week plan | `GET /v1/students/:id/plan?week` | `['plan', studentId, weekStart]` |
| Approve / generate | `POST /v1/plans/:id/approve` · `POST /v1/students/:id/plan/generate` | invalidates `plan` |
| Move / skip | `PATCH /v1/study-tasks/:id` | optimistic update of `plan`, rollback on error |
| Assign | `POST /v1/students/:id/study-tasks` (requested) | invalidates `plan` |
| Availability | `GET/PUT /v1/students/:id/availability` | `['availability', studentId]` |
| Streak, minutes | `GET /v1/students/:id/progress` | `['progress', studentId]` (shared with M07) |

- Mutations use idempotency keys where the API accepts them (`generate`).
- `plan_updated` push and finishing a session or assessment invalidate `plan` (and `progress`).
- Weeks are computed in the family timezone with `date-fns-tz`; `scheduledFor` is UTC.

## Pure functions (`src/features/plan/`)

- `weekOf(date, tz)`: Monday-Sunday local dates.
- `groupByDay(tasks, tz)`: ordered days with tasks; `moved` tasks are hidden (their replacement shows).
- `slotStatus(start, duration, availability, quietHours, tz)`: `inside | outside | quiet` for the assign form and drag.
- `validateRanges(slots)`: no overlaps, end after start, 15-minute steps.
- `taskActions(task, role)`: guardian → move/skip/see; student → move (planner tasks only)/see.
- `startTarget(task)`: session (lesson, review) / practice / mock exam / topic page for future tasks.
- `weeklyTotal(slots)`: minutes for «Unas 8 horas por semana».

Each is unit-tested.

## Components (new)

`WeekStrip`, `PlanBanner`, `PlanWarning`, `TaskRow` (kind icon + word, time, duration, status, assigned tag), `TaskActionsSheet`, `AssignStudyForm` (`TopicPicker`, `KindSegment`, `DateTimeField`, `DurationSegment`, `SlotHint`), `AvailabilityEditor` (`DayRanges`, `TimeRangeField`), `GoalRing` (`react-native-svg` is not installed: built with two half-circle views or a conic gradient on web; or approved later), `StreakCard`. Drag on tablet/web: `react-native-gesture-handler` + Reanimated (already planned in M05b).

## Copy samples (drafts for Jose)

- Guardian («usted»): «Plan propuesto por Frankie» · «Aprobar» · «Examen de Matemáticas el jueves. No hay horario libre el miércoles: agregue uno o asigne una práctica.» · «Asignada por usted» · «Fuera de su horario de estudio» · «¿Volver a proponer? Las tareas movidas se reemplazan; las que usted asignó se mantienen.»
- Student («tú»): «82 de 120 min de tu meta» · «🔥 5 días seguidos» · «¡Empecemos una nueva racha!» · «La asignó tu encargado» · «Para hoy».

## Risks

- **#18 not merged and endpoints requested:** assign, source, carry-over and student limits are needed for M08-R05, R06, R09. Until then, assign is behind a flag and permissions are only client-side (not acceptable for release).
- **Goal ring without `react-native-svg`:** a view-based ring is limited; if it looks poor, ask to add the dependency.
- **Drag across days** on web and tablet needs care with scroll; the sheet is always available.
