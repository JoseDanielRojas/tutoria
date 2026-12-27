# M07 Student progress: frontend tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]**. Each task names the requirements it covers and its test.

## Prerequisites
- [ ] 0a. **[B]** Progress contracts and endpoints. In review: JoseDanielRojas/tutoria#16. Until merged, tasks use mocks validated by the #16 schemas.
- [ ] 0b. **[B]** Mastery history per subject, newest first (see spec *Dependencies*). Not blocking: a fallback is specified.
- [ ] 0c. The X01 student screens (Hoy, Materias, topic page) and M03 task 1 (TanStack Query).

## Tasks
- [ ] 1. Progress API calls, mocks (`src/api/mocks/m7.ts`) and the pure functions (`topicState`, `pillarCounts`, `pillarLine`, `timeline`, `barLabel`) — covers M07-R01, R02, R05, R06, R08, test: `src/features/progress/*.test.ts` (M07-AC02, M07-AC04, M07-AC05).
- [ ] 2. `MasteryChip`, `PillarBar`, `CoverageBar` — covers M07-R01, R02, R10, test: component (M07-AC01, M07-AC07).
- [ ] 3. Hoy: «Para reforzar» rail and «Mis materias» — covers M07-R03, R04, test: component (M07-AC03).
- [ ] 4. Materias covers and the topic page pillars — covers M07-R05, R06, test: component.
- [ ] 5. «Mi progreso» and «Cómo avancé» — covers M07-R07, R08, test: component.
- [ ] 6. Refresh after sessions and assessments; states; logging pass — covers M07-R09..R11, test: component (M07-AC06) + logger scrubbing.
