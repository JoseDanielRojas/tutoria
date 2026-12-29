# X03 Spoken class: frontend tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]**. Not started until `spec.md` is approved.

## Prerequisites
- [ ] 0a. M05 session merged, and M05b dictation (its library and its on-device rule). Blocks from task 2.
- [ ] 0b. Jose answers open question 6. Blocks the part of task 1 with children.
- [ ] 0c. **[B]** Number words in the math grader (spec *Dependencies* 1). Blocks releasing spoken math answers.
- [ ] 0d. **[B]** `intent` in the text of a turn (2) and the short-answer rule (3). Until merged, typed questions offer only the help buttons.
- [ ] 0e. **[B]** `delivery` in the turn, with its prompt and evals (4). Until merged, R07 depends on what the tutor writes.
- [ ] 0f. **[B]** `voiceAllowed` (5) and open question 1. Blocks releasing; until merged, tasks use mocks.
- [ ] 0g. **[B]** Cloud voice by sentence (6). Does not block: the device voice is used.
- [ ] 0h. M06 assessments. Blocks only task 8.

## Tasks
- [ ] 1. **Device trial**, a throwaway screen outside the app: iOS 17+, Android 13+ and the browsers of the pilot. Measures misheard answers, **answers of one word or one number apart**, short answers in English, options sent by mistake, wrong turn ends, echo, and time to the first sound. Report in `design.md`; go or no-go with Jose — covers X03-R08, R10, R19, R25, R30, test: report (X03-AC19).
- [ ] 2. Pure functions: end of turn, option matching, phrases, math in words, sentence queue and availability — covers X03-R05, R06, R08, R13, R16, R20, test: `src/features/voice/*.test.ts` (X03-AC03, AC04, AC05, AC08, AC10).
- [ ] 3. `Listener` on the device, microphone permission, closing in every case, and no logs — covers X03-R19, R21, R22, R29, test: unit + component with a fake recognizer (X03-AC12, AC13, AC18, AC24, AC26).
- [ ] 4. Conversation reducer and hook over the M05 stream: turns, sentence-by-sentence voice, interruption by tap, words as heard — covers X03-R04, R05, R09, R11, R24, R25, test: component with recorded SSE (X03-AC01, AC03, AC06).
- [ ] 5. Choosing and changing between speaking and writing, permission and device states — covers X03-R01, R02, R03, R20, R21, test: component (X03-AC02, AC12).
- [ ] 6. Graded questions: confirmation, matching, types answered by touch, «no sé» — covers X03-R12, R13, R14, R16, test: component (X03-AC07, AC08, AC10).
- [ ] 6b. Choosing sends, also in writing; notes in FE-ANS-01 and M05-R12 — covers X03-R30, R31, R32, test: unit + component with fake timers (X03-AC20, AC21, AC22, AC23).
- [ ] 7. Silence, noise, no connection, retry, budget and safety card; Frankie's states — covers X03-R17, R23, R26, R28, test: component (X03-AC11, AC14, AC15, AC25).
- [ ] 8. Practice and mock exams by voice — covers X03-R15, R30, R32, test: component (X03-AC09, AC23).
- [ ] 9. English — covers X03-R18, test: component (X03-AC16).
- [ ] 10. Short turns with `delivery: 'voice'` (after 0e) — covers X03-R06, R07, test: component with recorded SSE; evals are part of 0e.
- [ ] 11. Accessibility and logging pass on real devices — covers X03-R22, R27, R29, test: component (a11y) + manual (X03-AC13, AC17, AC18).
- [ ] 12. Interrupting by voice, only if task 1 shows that it works — covers X03-R10, test: component + manual on devices.
