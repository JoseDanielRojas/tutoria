# M08b Student plan, month and year: frontend

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José), Jose (approves, per specs/README.md)
Scope refs: ALCANCE §3 (M8 Plan de estudio) · System spec refs: FE-NAV-03 (tab Plan), FE-STU-01, FE-STU-03, BE-PLN-01..05, BE-CAL-02
Backend contract: JoseDanielRojas/tutoria#18 (`packages/contracts/src/planner`, `packages/contracts/src/calendar`)
Design refs: `DESIGN.md`, `specs/features/X01-frankie-brand/`, screens PDF shared with Developer B on 2026-12-28 (page 16 shows Mes)
Builds on: M08 (the student's week, task actions), M09 (school events)

> **Slice:** two more views in the student's **Plan** tab: **Mes** and **Año**. They put the school calendar, the study plan and the days already studied in one place. The week view stays in M08. The guardian's month and year are out of this slice: they wait for the decision to join Calendario and Plan (JoseDanielRojas/tutoria#48, point 6).

---

## Problem and goal

M08 shows one week. Schools send a calendar for the whole year, with exam weeks and vacations, and a child cannot see how today's task leads to an exam that is a month away. The family that is testing the design asked for a wider planner, fed by the school calendar and by everything else Frankie knows.

**Success:** a student opens Mes or Año and can answer three questions without help: when are my next exams, what do I do to get there, and when do I rest. Nothing on the screen makes a day without study look like a failure.

## Users and scenarios

1. **Month.** Sofía opens Mes. She sees the quiz on the 20th, taps the 21st and reads what she has to do that day.
2. **Year.** In Año she sees «Exámenes parciales, II trimestre», in 35 days, and the vacations right after. She taps June and it opens in Mes.
3. **Getting ready.** «Así te preparas» lists the study weeks before the exams, one subject per line.
4. **A day off.** She taps a holiday and reads that there are no classes.
5. **No calendar yet.** Mateo's guardian has not added the school calendar. Año says so, and the months still show what he studied.

## Requirements

| ID | Requirement (EARS) | Priority |
|---|---|---|
| M08b-R01 | The Plan tab shall have a switch **Semana / Mes / Año**. It opens in Semana (M08-R08). The view and the selected day are kept while the app is open, and on web they are in the URL. | Must |
| M08b-R02 | **Mes** shall show one month, weeks from Monday, with previous and next month inside the calendar year. Each day marks: exam, no classes, another school date, study week, tasks of the plan, and studied minutes. A legend names every mark. | Must |
| M08b-R03 | **School dates:** only `confirmed` events of the student appear, from `GET /v1/students/:id/events`. `meeting` and `notice` are not shown to students (M09-R10), and neither is the description of an event. | Must |
| M08b-R04 | **Days of an event:** the app shall place events by day in the family timezone. For all-day events `endsAt` is the midnight **after** the last day, so the last day shown is the one before it. An event of several days marks all of them and is named on its first day and on each Monday. | Must |
| M08b-R05 | **Selected day:** under the grid (beside it on desktop), the day shows its school dates, its study week, the minutes studied and its tasks. It opens on today; in another month, on its first school date, or on the 1st. An empty day says so in one plain sentence. | Must |
| M08b-R06 | **Tasks** come from the plan of each week, from the current one on (`GET /v1/students/:id/plan?week`). Starting and moving them follow M08-R09 and M08-R10. If a future week has no plan, the day says «Frankie arma tu plan semana a semana»; the app never invents tasks. | Must |
| M08b-R07 | **Past days** shall show the minutes studied («Estudiaste 25 minutos»), and the month its total of days («Este mes llevas 9 días de estudio»). A past day without study shows nothing. | Must (after [B]) |
| M08b-R08 | **Dates of the month:** below the day, the list of the month's school dates, soonest first, with how long until each one («Mañana», «En 9 días»). In the current month, dates that ended are left out. Tapping one selects its day. | Must |
| M08b-R09 | **Año** shall show the days left until the next exam and until the next vacation, each with the title the family sees in the calendar, and the twelve months of the calendar year. Past months are folded on phones. Tapping a month opens it in Mes. | Must |
| M08b-R10 | **Study weeks:** Mes marks the study weeks before an exam, and Año lists them under «Así te preparas» with their dates and subject. They come from the server (see *Dependencies*); the app never works them out. Until then the mark, its legend entry and the list are hidden. | Must (after [B]) |
| M08b-R11 | **No classes:** `holiday` events mark their days as «Sin clases». The app says that Frankie sets no tasks that day only if the planner really skips it (see *Open questions* 1). A task the guardian assigned that day is still shown. | Must |
| M08b-R12 | **No school calendar:** if the year has no `exam` and no `holiday`, Año shows «Falta el calendario de tu escuela» in place of the countdowns, and that the guardian can add it. If there are dates but none left this year, the countdowns are simply hidden. | Must |
| M08b-R13 | While a circular the student sent waits for the guardian (M09-R09), Plan shall say «Tu encargado está revisando las fechas de tu circular». Its dates appear only when confirmed. | Should (after [B]) |
| M08b-R14 | **No pressure** (FE-STU-03, X01-R14): no mark for days without study, no overdue counter, no percentage of the year, no comparison, and no alarm color on exams. | Must |
| M08b-R15 | States: loading (skeleton of the grid), error with «Reintentar», and offline with the last data and the offline notice. If only one source fails, the rest is shown, with one line that says what is missing. | Must |
| M08b-R16 | The data shall refresh as in M08-R12, and also when an event changes, a calendar syncs or an import is confirmed. | Must |
| M08b-R17 | Accessibility: each day is one button that reads its date, school dates and tasks; every mark has a shape or word besides its color; targets ≥ 44 pt / 48 dp (in Año the target is the whole month); arrow keys move between days on web; no text is cut at the largest font step. | Must |
| M08b-R18 | The app shall not log or send to Sentry event titles, topic titles or study minutes; only ids, types and counts (M08-R14, M09-R13). | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| M08b-AC01 | Given an all-day event from 5 to 16 July (`endsAt` = 17 July 00:00 in Costa Rica), then 5 to 16 are marked and 17 is not. | unit |
| M08b-AC02 | Given an event at 19:00 in Costa Rica (the next day in UTC), then it appears on its local day. | unit |
| M08b-AC03 | Given a month that starts on a Saturday, then the grid starts on the Monday before and every day appears once. | unit |
| M08b-AC04 | Given proposed, cancelled, `meeting` and `notice` events, then none appears. | unit + component |
| M08b-AC05 | Given a future week without a plan, then its days have no tasks and say that Frankie plans week by week. | component |
| M08b-AC06 | Given a task assigned by the guardian on a holiday, then the day shows both, and the task cannot be moved by the student. | component |
| M08b-AC07 | Given a past day with 25 minutes and another with none, then the first says «Estudiaste 25 minutos» and the second has no mark. | component |
| M08b-AC08 | Given a year without exams or holidays, then the missing calendar message appears; given only past ones, then neither message nor countdowns appear. | unit + component |
| M08b-AC09 | Given the student taps June in Año, then Mes opens in June on its first school date. | component |
| M08b-AC10 | Given that the events fail and the plan loads, then tasks appear with a line about the missing dates and «Reintentar». | component |
| M08b-AC11 | Given a screen reader, then a day reads «jueves 20 de mayo, Quiz de Matemáticas, 1 tarea», and the legend is not needed to understand it. | component (a11y) |
| M08b-AC12 | Given no study weeks from the server, then no mark, legend entry or «Así te preparas» appears. | component |

## Out of scope

- The guardian's month and year (after JoseDanielRojas/tutoria#48, point 6). They can reuse the pure functions of this slice.
- Adding, editing or importing dates (M09), and school emails.
- How the planner spreads study over several weeks: engine work, Developer B's.
- Years other than the current one.

## Dependencies (Developer B)

Works with JoseDanielRojas/tutoria#18 as it is: events of a student in a range of up to 400 days (students only get confirmed ones), and the plan by week.

**Contract (reviewed by both developers).** The first two were raised in JoseDanielRojas/tutoria#48; `design.md` proposes their shape.
- [ ] 1. **Minutes studied per day** in a range, for M08b-R07. Today the API gives only the total of the current week.
- [ ] 2. **Study weeks** before an exam, for M08b-R10. Needs the decision on how study is spread (#48, points 1 and 2).
- [ ] 3. **A circular that waits for the guardian**, for M08b-R13. Students do not receive `proposed` events and cannot read imports, so the app has no way to know. A yes or no is enough.

**For M09, found while writing this spec**
- [ ] 4. When a guardian adds a date of several days by hand, the app must send `endsAt` as the midnight after the last day, like the iCal and CSV imports do. `POST /v1/events` accepts any end, so a wrong one is not rejected.

## Decisions

- **Three views in one tab**, not a separate calendar tab for students (design approved by Developer A, 2026-12).
- **The past shows what was studied, never what was missed** (Developer A's call, from FE-STU-03).
- **The title comes as the family wrote it.** The app does not build phrases around it («Para los exámenes…»), because titles are free text.
- **The calendar year, January to December,** which holds the whole Costa Rican school year (Developer A's call).

## Open questions (Jose)

1. **Days without classes** (#48, point 3): does the planner skip holidays and vacations? Today it does not look at them, so a task can fall on one.
2. **Quizzes** (#48, point 4): today they are imported as `exam`, so they appear as an exam here too. Should they look different?
3. **Copy** in `design.md`.
