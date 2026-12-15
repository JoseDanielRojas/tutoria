# M09 School calendar: frontend design

Companion to `spec.md`. Contracts: JoseDanielRojas/tutoria#18 (`packages/contracts/src/calendar`).

## Approaches considered

**Getting school dates in**
- **A. Add «Foto o PDF del cronograma» with AI reading (chosen),** on top of manual, iCal and .ics/CSV. Matches how Costa Rican schools share dates; needs a backend job and AI budget.
- B. Only what #18 offers (manual, iCal, files). No new backend, but most families would type every exam.

**Review UI:** one preview screen for every import format (photo, PDF, .ics, CSV), since #18 already returns one `CalendarImportPreview` shape. Reuses M03's camera and M03's polling pattern.

## Screens and routes

| Screen | Route | Notes |
|---|---|---|
| Calendario | `guardian/(tabs)/calendar.tsx` | filter, Mes/Semana/Lista, banner, FAB |
| Event form | `guardian/calendar/event.tsx` (`?id` to edit) | manual create/edit/delete |
| Proposed review | `guardian/calendar/pending.tsx` | confirm / edit / cancel |
| Import sheet | sheet in Calendario | three paths + connections |
| Capture | `calendar/capture.tsx` (shared by guardian and student) | M03 camera, max 10 pages |
| Import review | `guardian/calendar/import/[id].tsx` | preview → confirm |
| iCal link | `guardian/calendar/connect.tsx` | consent check |
| Student countdown | `student/(tabs)/index.tsx` section | X01 Hoy |

## Data flow

| Need | Call | Query key |
|---|---|---|
| Family events | `GET /v1/events?from&to&studentId` | `['events', from, to, studentId?]` |
| Student events | `GET /v1/students/:id/events?from&to` | `['student-events', studentId, from, to]` |
| Create / edit / delete | `POST /v1/events` · `PATCH` · `DELETE /v1/events/:id` | invalidate `events`, `plan` (M08) |
| Connections | `GET/POST /v1/calendar-connections`, `POST …/:id/sync`, `DELETE …/:id` | `['calendar-connections']` |
| Import | `POST /v1/uploads` (`calendar_import`) → `POST /v1/calendar-imports` → `GET /v1/calendar-imports/:id` (poll every 3 s while `processing`, requested) → `POST …/confirm` | `['calendar-import', id]` |

- Ranges: month view loads the visible 6 weeks; list loads 60 days forward; always ≤ 400 days.
- Confirming events or an import invalidates `plan` because the planner regenerates after a new exam (BE-PLN-05).
- The iCal URL is held only in the form state and cleared after the request.

## Pure functions (`src/features/calendar/`)

- `monthGrid(month, tz)`, `weekDays(date, tz)`, `groupByDay(events, tz)`.
- `eventVisual(type)`: icon, i18n key, color token.
- `issueText(issue)`: i18n key for each `ImportIssueCode` and `CalendarSyncErrorCode`.
- `itemNeeds(item)`: what is missing before confirm (subject for exams, students).
- `nextExam(events, now, tz)`: the countdown (21-day window, «Hoy», «Mañana», «n días»).
- `studentVisible(event)`: hides `meeting` and `notice`.

Each is unit-tested.

## Components (new)

`CalendarFilter`, `ViewSwitch`, `MonthGrid` (day cells with type dots and an accessible summary per day), `WeekList`, `EventRow`, `PendingBanner`, `EventForm` (`TypeChips`, `SubjectPicker`, `StudentChips`, `DateTimeField`, `TopicChips` with free labels), `ImportSheet`, `ConnectionRow`, `ImportReview` (`PreviewItem`, `IssueNote`), `ExamCountdown`. Reuses M03 `CaptureScreen` and `PageStrip`.

## Copy samples (drafts for Jose)

- Guardian («usted»): «3 eventos por confirmar» · «Traer fechas del colegio» · «Foto o PDF del cronograma» · «Frankie está leyendo las fechas…» · «Frankie encontró 5 fechas. Revise y corrija antes de guardar.» · «No se leyó la materia con claridad.» · «¿Para quién? Elija el hijo.» · «No se pudo leer el enlace. Revise que esté completo.»
- Student («tú»): «3 días · Examen de Matemáticas» · «Tu encargado revisará las fechas.»

## Risks

- **Photo/PDF reading not in #18:** M09-R05 and M09-R09 depend on it; the rest can ship first behind a flag.
- **Reading quality:** handwritten or blurry circulars; the review screen and «Por confirmar» keep a human in the loop.
- **Month view on small phones:** dots only; the list view is the accessible default for screen readers.
