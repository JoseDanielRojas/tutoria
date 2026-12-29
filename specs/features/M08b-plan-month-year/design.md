# M08b Student plan, month and year: frontend design

Companion to `spec.md`. Server facts checked on JoseDanielRojas/tutoria#81 (`efbf3ed`), which includes #18.

## Approaches considered

**Where it goes**
- **A. Three views in the Plan tab (chosen).** One place for «what do I have to do», near or far.
- B. A Calendario tab for students. A fifth tab, and school dates away from the tasks that prepare for them.
- C. Only a list of dates. Simple, but it does not show how much time there is between today and an exam.

**Study weeks**
- **A. The server sends them (chosen).** The planner is the only one that decides, so the calendar and the weekly plan cannot disagree.
- B. The app counts three weeks back from each exam. No contract change, but it is a pedagogy rule outside `packages/engine`, and it would promise weeks the planner may not follow.

**Tasks of a month**
- **A. The plan of each visible week, from the current one on (chosen).** At most six calls, usually one with data, and shared with the week view. No contract change.
- B. A new endpoint by range. Fewer calls; worth it only if plans are made for many weeks ahead.

## API

| Need | Call | Query key |
|---|---|---|
| School dates | `GET /v1/students/:id/events?from&to`, the whole calendar year | `['student-events', studentId, year]` |
| Tasks | `GET /v1/students/:id/plan?week` | `['plan', studentId, weekStart]` (shared with M08) |
| Minutes per day | `GET /v1/students/:id/study-days?from&to` (new) | `['study-days', studentId, year]` |
| Study weeks | `GET /v1/students/:id/study-weeks?from&to` (new) | `['study-weeks', studentId, year]` |

Year bounds are local midnights in the family timezone, sent in UTC. An event that touches the range comes back whole, so the app cuts it to the year.

Proposed contract, in `packages/contracts/src/progress` and `packages/contracts/src/planner` (both developers review it):

```ts
/** Days with study activity, in the family timezone. Days without it are not sent. */
export const StudyDays = z.object({
  studentId: Id,
  days: z.array(z.object({ date: IsoDate, minutes: z.number().int().min(0) })),
});

/** Weeks that prepare for an exam, decided by the planner. */
export const StudyWeeks = z.object({
  studentId: Id,
  weeks: z.array(
    z.object({
      weekStart: IsoDate,
      eventId: Id,
      subjectIds: z.array(Id),
      hasMockExam: z.boolean(),
    }),
  ),
});
```

- `StudyDays` should count minutes with the same rules as `weeklyMinutes`, and split a class that crosses midnight. Each day is rounded down, so the days of a week can add up to a few minutes less than its total.
- Both accept up to 400 days, like events.

## Data

No table changes for the app. `StudyDays` can be computed from sessions and assessments (`activity.ts` already does it for one range). Whether study weeks are stored or computed is Developer B's call.

## Engine / AI

No AI. Study weeks belong to the planner in `packages/engine` and are not designed here.

## UI

| Surface | File | Content |
|---|---|---|
| Plan | `student/(tabs)/plan.tsx` (M08) | switch and the active view |

Phone and tablet: grid, selected day, dates of the month, in one column. Desktop: grid on the left, the day and the dates on the right.

**Pure functions** (`src/features/plan/calendar/`), each with unit tests and no React:
- `eventDays(event, timezone)`: first and last local day, where the last day is the local day of the instant just before `endsAt` (M08b-R04). An end at midnight and one at 23:59 both give the right day.
- `studentEvents(events)`: drops what a student does not see (M08b-R03).
- `monthGrid(year, month)`: weeks from Monday; days outside the month are empty.
- `dayModel(date, sources)`: everything one day shows, also used for its spoken label.
- `openingDay(month, events, today)`: M08b-R05.
- `nextDates(events, today)`: next exam, next vacation (a `holiday` of more than one day) and whether the calendar is missing (M08b-R09, R12).

**Components:** `PlanViewSwitch`, `MonthGrid`, `DayCell`, `DayPanel`, `MonthDates`, `YearView`, `MiniMonth`, `StudyWeeksList`. `TaskRow` and the move sheet come from M08.

`MiniMonth` is one button with plain views inside, without a touch target per day: twelve months are about 365 small views, so they are memoized by month. No new dependency.

## Copy samples (es-CR, «tú», drafts for Jose)

- «Semana» · «Mes» · «Año»
- Legend: «Examen» · «Semana de estudio» · «Sin clases» · «Otra fecha» · «Tarea de tu plan» · «Estudiaste»
- «Este mes llevas 9 días de estudio» · «Fechas de mayo» · «En 9 días» · «Hasta el 2 de julio»
- «Todavía no hay nada para este día. Frankie arma tu plan semana a semana.» · «No tienes tareas para hoy.»
- «No hay clases.» and, only after Open question 1: «No hay clases, y Frankie tampoco te pone tareas.»
- «Así te preparas» · «Un poquito cada semana, para llegar con calma.»
- «Falta el calendario de tu escuela» · «Cuando tu encargado lo agregue, aquí verás cuánto falta para los exámenes y las vacaciones.»
- «No pudimos traer las fechas de tu escuela.» · «Reintentar»

## Risks

- **Two of the three questions in *Success* depend on #48.** Without study weeks and minutes, Mes and Año still show school dates and the tasks of the week, which is useful but less.
- **An exam week without a subject** stays `proposed` when it is imported, so the student does not see it until the guardian confirms it. The planner also skips it today (#48, point 1): the student would see the exams but no tasks for them.
- **Wrong last day** in dates typed by hand (*Dependencies* 4): shown one day short.
- **Many dates on one day** on a small phone: the cell shows the marks and at most one name; the day panel has them all.
