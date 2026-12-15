# M11 Parent dashboard: frontend tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]**. Each task names the requirements it covers and its test.

## Prerequisites
- [ ] 0a. **[B]** Progress, alerts and conversations (JoseDanielRojas/tutoria#16); safety alerts and notifications (JoseDanielRojas/tutoria#18). Until merged, tasks use mocks validated by their schemas.
- [ ] 0b. **[B]** Study notifications, finish rule, session result, misconceptions, budget status (see spec *Dependencies*).
- [ ] 0c. M07 components (`MasteryChip`, `PillarBar`, `CoverageBar`, `Timeline`), M05 message renderers, M08 assign form.

## Tasks
- [ ] 1. Report API calls, mocks (`src/api/mocks/m11.ts`) and the pure functions (`examReadiness`, `evidenceLine`, `sessionResult`, safety keys) — covers M11-R01, R02, R04, R08, test: `src/features/reports/*.test.ts` (M11-AC01, M11-AC02, M11-AC04).
- [ ] 2. Inicio: switcher, week, exams, reinforce with «Asignar práctica», subjects — covers M11-R02, R12, test: component (M11-AC03).
- [ ] 3. Subject and topic detail — covers M11-R03, R04, test: component.
- [ ] 4. Clases and read-only conversation — covers M11-R05, R06, R14, test: component (M11-AC05).
- [ ] 5. Safety alerts card and detail — covers M11-R09, test: component (M11-AC07).
- [ ] 6. Study notifications deep links and «Cómo le fue» — covers M11-R07, R08, test: component (M11-AC06).
- [ ] 7. Student notice, budget card, states, logging pass — covers M11-R10, R11, R13, R14, test: component (M11-AC08) + logger scrubbing (M11-AC09).
