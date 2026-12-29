# X04 English class: tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]**. Not started until `spec.md` is approved.

## Prerequisites
- [ ] 0a. M05 session merged, and the specs M05b, X02 and X03 approved. If they change, review this one first.
- [ ] 0b. Jose answers open questions 1 to 5.
- [ ] 0c. **[B]** Language marks and `language` on questions (*Dependencies* 1). Blocks from task 2.
- [ ] 0d. X03 tasks 2 to 6 (listening, turns, confirmation). Blocks only task 9: the rest works in writing.

## Contract and server
- [ ] 1. **[A+B]** Contract: `UiActivity`, `activity` turn, `meaning`, `phrases` in the summary, and how an older app is handled — covers X04-R04, R05, R29, test: schema tests, with the answer-key walk of BE-TUT-05.
- [ ] 2. **[B]** Understanding rules, pure: words, phrase and shop — covers X04-R06..R14, test: `packages/engine/src/activities/*.test.ts` (X04-AC02, AC03, AC05, AC06). Developer A brings the rules and cases of the mockup.
- [ ] 3. **[B]** Activity turns in the API: state, resume, safety check, engine counters untouched, no logs — covers X04-R12, R13, R15, R16, R28, R31, R34, test: `turns.int.test.ts` (X04-AC04, AC07, AC10, AC15, AC17, AC18).
- [ ] 4. **[B]** Grading of English: apostrophes, contractions, several accepted answers, Spanish and dictated answers — covers X04-R17, R23, R24, test: `rule-graders.test.ts`, `grading.test.ts`, integration (X04-AC08, AC11, AC12).
- [ ] 5. **[B]** Prompts and intent call, with evals (they cost money: ask first) — covers X04-R01, R02, R30, R31, R32, test: `packages/ai/evals/ingles/**` (X04-AC16, AC17).

## App
- [ ] 6. `marked-text`, voices by part, slower speed and the notice of missing voice — covers X04-R02, R03, R19, test: unit + component (X04-AC01).
- [ ] 7. Words and phrase boards — covers X04-R06, R07, R10, R33, test: component with recorded SSE (X04-AC02, AC03).
- [ ] 8. Shop board, help bar of a language subject, options that can be heard, and summary — covers X04-R08, R18, R21, R28, R29, R33, test: component with recorded SSE (X04-AC09, AC15).
- [ ] 9. With X03: language switch, matching of options, start screen and device states — covers X04-R20, R22, R25, R26, R27, R35, test: unit + component (X04-AC13, AC14, AC19).
- [ ] 10. Accessibility and logging pass on real devices — covers X04-R33, R34, test: component (a11y) + manual (X04-AC18).

## Content
- [ ] 11. **[A+B]** First topic, «En la soda», reviewed by an English teacher and by Jose, and loaded as lesson blocks (X02) — covers X04-R01, R05, R08, R30, test: content checks of X02-R23 + manual.
