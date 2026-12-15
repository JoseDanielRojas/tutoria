# M09 School calendar: frontend

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José), Jose (approves, per specs/README.md)
Scope refs: ALCANCE §5.1 (calendario escolar: iCal, Excel o PDF del cronograma, carga manual), §3 (M2 Calendario) · System spec refs: FE-CAL-01, FE-CAL-02, FE-STU-01 (next exam countdown), BE-CAL-01..04
Backend contract: JoseDanielRojas/tutoria#18 (`packages/contracts/src/calendar`, upload purpose `calendar_import`)
Design refs: `DESIGN.md`, `specs/features/X01-frankie-brand/`, `specs/features/M03-materials/` (camera), `specs/features/M09-calendar/mockup.html`

> **Slice:** the guardian's Calendario tab (views, manual events with evaluated topics, iCal link, .ics/CSV import, **photo or PDF of the school schedule**, confirming proposed events) and what the student sees (next exam countdown, upcoming events on Hoy, students may send a circular photo). Email import is phase 2 (BE-EML).

---

## Problem and goal

Exams with their topics drive the study plan (M08, BE-PLN-03). In Costa Rica most schools share dates as a PDF schedule or a paper circular, rarely as an iCal link, so typing every exam by hand would leave most plans without exams.

**Success:** a guardian photographs a circular and, after a quick review, its exams are in the calendar with subject, students and topics; a student sees how many days remain to the next exam and what to study.

## Users and scenarios

1. **Photo of a circular.** Ana photographs the December exam circular → Frankie finds 5 dates → she removes the parents' meeting, picks Mateo for the English exam → «Guardar 4 fechas».
2. **Student sends a circular.** Sofía photographs the circular her teacher handed out; the dates wait «Por confirmar» until Ana reviews them.
3. **Manual exam.** Ana adds «Examen · Matemáticas, jue 17, Fracciones y Decimales» for Sofía.
4. **iCal.** The school gives an iCal link; Ana pastes it, it syncs nightly.
5. **Countdown.** Sofía's Hoy shows «3 días · Examen de Matemáticas · Fracciones y Decimales» and the mock exam from her plan.

## Requirements

| ID | Requirement (EARS) | Priority |
|---|---|---|
| M09-R01 | **Calendar views** (FE-CAL-01): month, week and list, with a student filter (Todos or one), from `GET /v1/events?from&to&studentId`. Each type has an icon and a word as well as a color: Examen, Tarea, Proyecto, Feriado, Reunión, Actividad, Aviso. Cancelled events are hidden. | Must |
| M09-R02 | **Proposed events:** when any event is `proposed`, a banner «n eventos por confirmar» opens the review list; each can be confirmed (after filling what is missing: subject, students), edited or cancelled (`PATCH /v1/events/:id`). Proposed events show «Por confirmar» in every view. | Must |
| M09-R03 | **Manual event** (FE-CAL-01): type, title (prefilled «Examen · <materia>»), subject, students (default: all), date, time or all day, end (optional), description, and evaluated topics: chosen from the students' topics, or typed as text when there is no material yet (`topicLabels`). Create (`POST /v1/events`), edit, delete with confirmation (`DELETE /v1/events/:id`). | Must |
| M09-R04 | **Import sheet** with three paths, in this order: «Foto o PDF del cronograma» (M09-R05), «Enlace del calendario» (M09-R07), «Archivo .ics o CSV» (M09-R08), plus the list of connections. | Must |
| M09-R05 | **Photo or PDF of the schedule** (product decision A): the guardian takes up to 10 photos with the M03 camera (framing guide, retake) or picks images or one PDF; the app uploads them (`calendar_import` purpose, see *Dependencies*) and shows «Frankie está leyendo las fechas…» until the preview is ready, then the review of M09-R06. | Must |
| M09-R06 | **Import review** (same screen for photo, PDF, .ics and CSV; FE-CAL-02): thumbnail or file name, «Frankie encontró n fechas», each item with a checkbox (all on), type, subject, date, students and topics; items with doubts show the reason in words (subject not read, student not recognized, topic not matched, duplicate); tapping an item edits it; file-level errors show as sentences with «Volver a intentar». «Guardar n fechas» confirms (`POST /v1/calendar-imports/:id/confirm` with `excludeIndexes`). The preview expires at `expiresAt`; after that the app offers to read it again. | Must |
| M09-R07 | **iCal link** (FE-CAL-02): label, URL (`https://` or `webcal://`), students; requires the `calendar_access` consent (opens the consent if missing). The URL is never shown again or stored on the device after sending. Each connection shows label, students, last sync, status and the error in words (from `CalendarSyncErrorCode`); actions «Sincronizar ahora» and «Quitar» (with confirmation). | Must |
| M09-R08 | **File import** (FE-CAL-02): pick a `.ics` or `.csv`; «Descargar plantilla CSV» shares the template; then the review of M09-R06. | Must |
| M09-R09 | **Student sends a circular** (product decision): students can take or pick the photo from Materias or Hoy («Subir circular»); the resulting events are created `proposed` and only the guardian can confirm them; the student sees «Tu encargado revisará las fechas». | Must |
| M09-R10 | **Student countdown** (FE-STU-01): Hoy shows the next confirmed exam within 21 days: days left («Mañana», «Hoy»), subject and the student's own topics, and a link to the plan task that prepares for it (M08) when there is one. Below, upcoming confirmed exams, assignments, projects, holidays and activities for 14 days (`GET /v1/students/:id/events`); meetings and notices are not shown to students. | Must |
| M09-R11 | Dates in the family timezone; all-day events have no time; event lists refresh after any change, a sync, or an import confirm. | Must |
| M09-R12 | Loading, empty («Todavía no hay fechas: tome una foto de la circular o agregue un examen»), error and offline states; i18n («usted» guardian, «tú» student); targets ≥ 44 pt / 48 dp. | Must |
| M09-R13 | **Privacy:** the app never logs event titles, descriptions, topic labels or URLs; photos go only to the private upload; the private iCal URL lives only in the request. | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| M09-AC01 | Given events of each type, then each shows its icon and word, and the month view marks the days. | component |
| M09-AC02 | Given 3 proposed events, then the banner reads «3 eventos por confirmar», and confirming one without students is blocked until a student is chosen. | component (mock API) |
| M09-AC03 | Given a manual exam with two existing topics and one typed label, then the request carries `topicIds` and `topicLabels`. | component |
| M09-AC04 | Given a preview with 5 items and 2 warnings, when the guardian unchecks one and saves, then confirm is called with that index excluded and the button read «Guardar 4 fechas». | component |
| M09-AC05 | Given an iCal connection with `lastError` `fetch_failed`, then it shows the Spanish sentence for it and «Sincronizar ahora». | component |
| M09-AC06 | Given a student upload of a circular, then the student sees «Tu encargado revisará las fechas» and cannot confirm events. | component |
| M09-AC07 | Given a confirmed exam in 3 days for the student, then Hoy shows «3 días» with its subject and topics; given a parents' meeting, then it is not shown to the student. | unit (countdown) + component |
| M09-AC08 | Given any M09 screen, then no log event contains titles, labels or URLs. | unit (logger scrubbing) |

## Out of scope

- Email import (BE-EML, phase 2) and CloudCampus (agreement pending).
- School terms editor (`school-terms`): later, with onboarding.
- Recurring manual events.

## Dependencies (Developer B)

Delivered in JoseDanielRojas/tutoria#18 (not merged yet): events, connections, .ics/CSV imports with preview, `calendar_import` uploads (images, PDF, .ics, CSV).

Requested (contract change, reviewed by both developers; touches `packages/ai` and the AI budget):
- [ ] **Read a photo or PDF of a school schedule:** `CalendarImportFormat` gains `image` / `pdf`, with one or more `uploadId`s (up to 10 photos); a worker job uses the extraction model to return the same `CalendarImportPreview`, all items `proposed`-level with warnings where unsure; preview status `processing` until ready (the app polls `GET /v1/calendar-imports/:id`). Only events are stored, never the circular's text (names of teachers or other children may appear).
- [ ] **Students can start an import** from a photo; the confirm creates events `proposed` (guardian confirms) and notifies the guardian.
- [ ] **CSV template download:** a URL or endpoint for the template file (it lives in `packages/calendar`).
- [ ] **Student event types:** confirm that `GET /v1/students/:id/events` may include meetings and notices, so the app filters them (or the server does).

## Decisions

- **Photo or PDF of the schedule** is part of M09 (product decision A, 2026-12-14).
- **Students may send a circular; dates stay «Por confirmar» until the guardian reviews them** (product decision, 2026-12-14).
- **Students do not see parents' meetings or notices** (Developer A's proposal; not objected).

## Open questions

- Privacy and AI budget of reading circulars (Jose): only events are kept; who pays the extraction (family AI budget).
- Copy of warnings and errors: for Jose.
