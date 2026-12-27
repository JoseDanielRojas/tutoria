# M05b Advanced answers: frontend tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]**. Each task names the requirements it covers and its test.

## Prerequisites
- [ ] 0a. M05 tasks 1-5 (session reducer, turn runner, screen, whiteboard renderer, dock) and M03 tasks 2, 3 and 6 (image preparation, upload, camera).
- [ ] 0b. **[B]** `UiQuestion.blankKinds` and `grading.result.firstErrorIndex` (see spec *Dependencies*). Not blocking: fallbacks are specified.

## Tasks
- [ ] 1. Math text: keypad grammar and `mathTextToTex` preview — covers M05b-R01, R02, test: `src/components/answers/math-text.test.ts` (M05b-AC01).
- [ ] 2. `MathKeypad` and `MathField` (keypad, «Más», cursor, physical keyboard on web) — covers M05b-R01, R02, R11, test: component.
- [ ] 3. Fill blanks — covers M05b-R03, test: component (M05b-AC02).
- [ ] 4. Ordering with drag and ↑ ↓ — covers M05b-R04, R11, test: component (M05b-AC03).
- [ ] 5. Matching by taps — covers M05b-R05, test: component (M05b-AC04).
- [ ] 6. Math procedure step editor — covers M05b-R06, R10, test: component (M05b-AC05).
- [ ] 7. Photo answer: single-shot camera, crop, upload, photo turn — covers M05b-R07, R12, test: integration (M05b-AC06).
- [ ] 8. Dictation on-device (`expo-speech-recognition`, new dependency, asked first; web local processing) — covers M05b-R08, R09, R14, test: component (M05b-AC07, M05b-AC08, M05b-AC11) + manual on iOS/Android/web.
- [ ] 9. Accessibility and logging pass, and reuse check for M06 — covers M05b-R11..R13, test: component a11y + logger scrubbing (M05b-AC09, M05b-AC10).
