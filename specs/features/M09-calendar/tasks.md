# M09 School calendar: frontend tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]**. Each task names the requirements it covers and its test.

## Prerequisites
- [ ] 0a. **[B]** Calendar contracts and endpoints. In review: JoseDanielRojas/tutoria#18. Until merged, tasks use mocks validated by the #18 schemas.
- [ ] 0b. **[B]** Photo/PDF schedule reading, student-started imports, CSV template URL, student event types (see spec *Dependencies*).
- [ ] 0c. M03 camera (`CaptureScreen`) and TanStack Query (M03 task 1).

## Tasks
- [ ] 1. Calendar API calls, mocks (`src/api/mocks/m9.ts`) and the pure functions (`monthGrid`, `groupByDay`, `eventVisual`, `issueText`, `itemNeeds`, `nextExam`, `studentVisible`) — covers M09-R01, R02, R06, R10, test: `src/features/calendar/*.test.ts` (M09-AC07).
- [ ] 2. Calendario screen: filter, month/week/list, pending banner and review — covers M09-R01, R02, R11, test: component (M09-AC01, M09-AC02).
- [ ] 3. Manual event form (create, edit, delete, topics) — covers M09-R03, test: component (M09-AC03).
- [ ] 4. Import sheet, file import and the shared import review — covers M09-R04, R06, R08, test: component (M09-AC04).
- [ ] 5. iCal connections (consent, list, sync, remove) — covers M09-R07, test: component (M09-AC05).
- [ ] 6. Photo or PDF of the schedule (guardian and student) — covers M09-R05, R09, test: component (M09-AC06).
- [ ] 7. Student countdown and upcoming events on Hoy; states; logging pass — covers M09-R10, R12, R13, test: component (M09-AC07) + logger scrubbing (M09-AC08).
