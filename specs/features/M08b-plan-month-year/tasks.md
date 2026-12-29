# M08b Student plan, month and year: frontend tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]**. Not started until `spec.md` is approved.

## Prerequisites
- [ ] 0a. JoseDanielRojas/tutoria#18 merged (events and plan), and M08 task 6 (student «Mi plan»).
- [ ] 0b. **[B]** Minutes per day (spec *Dependencies* 1). Blocks only task 5.
- [ ] 0c. **[B]** Study weeks (spec *Dependencies* 2), after the decisions of JoseDanielRojas/tutoria#48. Blocks only task 6.
- [ ] 0d. **[B]** Know that a circular is waiting (spec *Dependencies* 3). Blocks only task 7.

## Tasks
- [ ] 1. Events query, mocks and the pure functions (`eventDays`, `studentEvents`, `monthGrid`, `dayModel`, `openingDay`, `nextDates`) — covers M08b-R03, R04, R05, R09, R12, test: `src/features/plan/calendar/*.test.ts` (M08b-AC01, AC02, AC03, AC04, AC08).
- [ ] 2. Switch, month grid and legend — covers M08b-R01, R02, R17, test: component (M08b-AC04, AC11).
- [ ] 3. Selected day with tasks, and dates of the month — covers M08b-R05, R06, R08, R11, test: component (M08b-AC05, AC06).
- [ ] 4. Year view with countdowns and missing calendar — covers M08b-R09, R12, R14, test: component (M08b-AC08, AC09).
- [ ] 5. Minutes studied in month and year — covers M08b-R07, R14, test: component (M08b-AC07).
- [ ] 6. Study weeks in month and year — covers M08b-R10, test: component (M08b-AC12).
- [ ] 7. States, refresh, circular notice and logging pass — covers M08b-R13, R15, R16, R18, test: component (M08b-AC10) + logger scrubbing.
