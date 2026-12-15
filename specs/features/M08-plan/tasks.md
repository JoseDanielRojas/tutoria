# M08 Study plan: frontend tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]**. Each task names the requirements it covers and its test.

## Prerequisites
- [ ] 0a. **[B]** Planner contracts and endpoints. In review: JoseDanielRojas/tutoria#18. Until merged, tasks use mocks validated by the #18 schemas.
- [ ] 0b. **[B]** Assign endpoint, `StudyTask.source`, carry-over of assigned tasks, student limits, `studyTaskId` on session/assessment creation, weekly goal source (see spec *Dependencies*).
- [ ] 0c. M03 task 1 (TanStack Query) and the X01 student Hoy screen.

## Tasks
- [ ] 1. Planner API calls, mocks (`src/api/mocks/m8.ts`) and the pure functions (`weekOf`, `groupByDay`, `slotStatus`, `validateRanges`, `taskActions`, `startTarget`, `weeklyTotal`) — covers M08-R04, R05, R07, R09, R10, test: `src/features/plan/*.test.ts` (M08-AC04, M08-AC08).
- [ ] 2. Guardian Plan screen: week strip, banner, warnings, task list — covers M08-R01..R03, R06, test: component (M08-AC01).
- [ ] 3. Task actions sheet (move, skip with undo) and drag on tablet/web — covers M08-R04, test: component (M08-AC02).
- [ ] 4. Assign study form — covers M08-R05, R06, test: component (M08-AC03, M08-AC04).
- [ ] 5. Study hours editor — covers M08-R07, test: component (M08-AC08).
- [ ] 6. Student «Mi plan» (ring, streak, tasks, permissions) and Hoy «Para hoy» — covers M08-R08..R11, test: component (M08-AC05..AC07, M08-AC09).
- [ ] 7. Refresh rules, states, logging pass — covers M08-R12..R14, test: component + logger scrubbing.
