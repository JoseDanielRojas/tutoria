# M06 Assessments: frontend tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]**. Each task names the requirements it covers and its test.

## Prerequisites
- [ ] 0a. **[B]** Assessment contracts and endpoints. In review: JoseDanielRojas/tutoria#16. Until merged, tasks use mocks validated by the #16 schemas.
- [ ] 0b. **[B]** `correctAnswer` in `ItemResult` and the open-assessment lookup (see spec *Dependencies*). Not blocking: fallbacks are specified.
- [ ] 0c. M05b answer controls (tasks 1-8) and M05 formula renderer (task 4).

## Tasks
- [ ] 1. Assessment API calls, mocks (`src/api/mocks/m6.ts`), `toAnswerInput` adapter and the open-assessment record — covers M06-R01, R04, R10, test: `src/features/assessments/assessments-api.test.ts`, `answer-input.test.ts`.
- [ ] 2. Start screen and entry points («Hacer la evaluación», «Practicar», «Simulacro») — covers M06-R01, R02, test: component.
- [ ] 3. Question screen (one per screen, progress, answer controls, save with retry) — covers M06-R03, R04, R12, test: component (M06-AC07, M06-AC08).
- [ ] 4. Practice result with feedback and correct answer — covers M06-R05, test: component (M06-AC01).
- [ ] 5. Mock exam: question map, change answers, timer with server offset, submit sheet, auto-submit — covers M06-R06..R08, R11, test: unit (timer) + component (M06-AC02..AC04).
- [ ] 6. Results and per-question review, next steps — covers M06-R09, test: component (M06-AC05).
- [ ] 7. Resume — covers M06-R10, test: component (M06-AC06).
- [ ] 8. Accessibility and logging pass — covers M06-R13, R14, test: component a11y + logger scrubbing (M06-AC09).
