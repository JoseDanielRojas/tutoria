# M05b Advanced answers: frontend

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José), Jose (approves, per specs/README.md)
Scope refs: ALCANCE §7.4 (question types), §13 AC «responder tocando, escribiendo, dictando y con foto en teléfono, tableta y computadora», §10 (privacy, minors) · System spec refs: FE-ANS-03 (dictation), FE-ANS-04..07, FE-CAM-01..04, FE-X-09, BE-TUT-05, BE-GRD-03
Backend contract: JoseDanielRojas/tutoria#15 (`TurnInput` `fill | order | match | steps | photo`, `UiQuestion`, `CreateUploadRequest` `answer_photo`)
Design refs: `DESIGN.md` (Answer controls), `specs/features/M05-session/`, `specs/features/M05b-answers/mockup.html`
Builds on: M05 (session screen and dock), M03 (camera, image preparation, upload queue)

> **Slice:** the answer controls M05 left as «coming soon», plus dictation. They live in the M05 dock and are reused by assessments (M06).

---

## Problem and goal

A class needs more than multiple choice: students complete fractions, order steps, match pairs, show their procedure and send a photo of their notebook, and young students need to speak instead of type. M05 ships the session with only choice and text answers; until these controls exist the tutor's other question types cannot be answered and the pilot criteria are not met.

**Success:** every question type the tutor can ask is answerable on phone, tablet and computer, by touch and by keyboard or screen reader, and a student can dictate a text answer without their voice leaving the device.

## Users and scenarios

1. **Fill blanks.** Sofía completes «2/3 = __/6» with Frankie's keypad and sees the fraction drawn under the field.
2. **Order.** Mateo drags four fractions into order; Ana, with a screen reader, uses ↑ ↓.
3. **Match.** Sofía taps «1/2», then «3/6»: both get the number 1. Tapping a pair undoes it.
4. **Procedure.** Mateo types two steps (`(1+2)/4`, `= 3/4`), checks the preview and sends; another time he taps «Enviar foto del cuaderno».
5. **Photo.** He photographs his notebook, crops it to the exercise and sends it.
6. **Dictation.** Sofía (2.º grado) taps the mic, says why 2/4 equals 1/2, corrects one word and sends. On a laptop without on-device dictation the mic is not shown and she types.

## Requirements

| ID | Requirement (EARS) | Priority |
|---|---|---|
| M05b-R01 | **Frankie's math keypad** shall be an in-app keypad (not the system keyboard) for math fields: digits, decimal comma, + − × ÷ =, fraction (`a/b` inserts `/`), parentheses, x, cursor ◀ ▶, delete and «Siguiente»; a «Más» panel adds powers, roots and other symbols. It writes **plain math text** in the syntax the server grades with mathjs (e.g. `(1+2)/4`, `x^2`, `sqrt(9)`); the decimal comma is sent as `.`. | Must |
| M05b-R02 | Every math field shall show a **live preview** of its text drawn as a formula (KaTeX, the M05 whiteboard renderer) under the field; text that cannot be drawn is shown as typed, never blocking sending. | Must |
| M05b-R03 | **fill_blanks** (FE-ANS-04): the stem is shown with each `___` replaced by a numbered field, in order (`blanks` fields). Fields in plain text sit inline; a blank inside a formula shows a numbered box in the formula and its field below. A field uses Frankie's keypad when it is a math blank (see *Dependencies*; until then: when the topic's subject is math), else the system keyboard, with a button to switch. «Enviar» is enabled when every field has text; it sends `fill` with `blanks` in order (each ≤ 200 characters). | Must |
| M05b-R04 | **ordering** (FE-ANS-05): `items` as cards that can be dragged by a grip (Reanimated + Gesture Handler) **and** moved with ↑ ↓ buttons on each card; the position number updates as they move; sends `order` with `itemIds` in the final order. Keyboard: the arrows work with focus on a card. | Must |
| M05b-R05 | **matching** (FE-ANS-05): `items` on the left, `matchTargets` on the right; the student taps one on each side to pair them, and both show the same pair number. Tapping a paired item undoes its pair. No drag. «Enviar (n de m)» is enabled when every left item is paired; sends `match` with `pairs` `[itemId, targetId]`. | Must |
| M05b-R06 | **math_procedure** (FE-ANS-06): a list of steps (1 to 30, each ≤ 300 characters), each a math field with keypad and preview; add, remove and reorder steps; sends `steps`. When `allowPhoto`, «Enviar foto del cuaderno» opens the photo answer instead. | Must |
| M05b-R07 | **Photo answer** (FE-ANS-07), for `photo_answer` and any question with `allowPhoto`: the M03 camera in single-shot mode (or the gallery), then a crop screen (draggable corners, «Tomar otra», «Usar foto»), then the M03 image preparation (≤ 2048 px, JPEG, no EXIF) and upload with `purpose: 'answer_photo'`, then a `photo` turn with `questionId` and `uploadId`. The no-people reminder of M03-R17 applies («Solo tu cuaderno, sin caras ni nombres»). | Must |
| M05b-R08 | **Dictation, on-device only** (FE-ANS-03, product decision): the mic button appears in text answers, the «¿Por qué?» field and free text **only when the device confirms on-device speech recognition for Spanish**. iOS/Android: `expo-speech-recognition` with on-device recognition required. Web: only when the browser confirms local processing; otherwise no mic. Audio never leaves the device and is never stored. | Must |
| M05b-R09 | While dictating, the field fills with the recognized text, a listening indicator shows, and tapping the mic (or silence) stops. The text stays editable; sending uses `text` with `via: 'dictation'` when any part was dictated, else `keyboard`. The app asks for microphone permission the first time the mic is tapped, never before. | Must |
| M05b-R10 | All controls follow M05's dock rules: validate locally, disable while sending, keep the typed answer on errors and offline, show `grading.result` inline, encouraging. For `math_procedure`, the step the server marks as the first error is highlighted when the backend provides it (see *Dependencies*). | Must (highlight after [B]) |
| M05b-R11 | Accessibility: every control works with a screen reader and an external keyboard (FE-X-07); drag always has a button alternative; pair numbers and positions are announced; the keypad keys have spoken labels («fracción», «elevado a»); targets ≥ 44 pt / 48 dp (primary: larger, M05-R20). | Must |
| M05b-R12 | Privacy: no answer text, dictated text, steps, photo or crop is logged or sent to Sentry (M05-R22); the answer photo is deleted from the device cache after upload; the mic is never left open off-screen. | Must |
| M05b-R13 | The controls shall be standalone components (question + value + onSubmit) so assessments (M06) reuse them unchanged. | Should |
| M05b-R14 | **English answers:** dictation shall recognize the answer's language: English (`en-US`, then `en-GB`, on-device) for questions whose answer language is English (see *Dependencies*; until then, every question in a topic of the English subject), Spanish otherwise. When both are available, a small «ES · EN» switch next to the mic lets the student change it for that answer. The mic follows the on-device rule of M05b-R08 per language: no English on-device recognizer means no mic for English answers. In English topics, text blanks (fill_blanks) use the system keyboard, not Frankie's keypad. | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| M05b-AC01 | Given the keypad, when the student types ( 1 + 2 ) a/b 4, then the field text is `(1+2)/4` and the preview draws a fraction with 1+2 over 4; `2,5` is sent as `2.5`; × and ÷ are sent as `*` and `/`. | unit + component |
| M05b-AC02 | Given a fill_blanks question with 2 blanks, then two numbered fields appear in order and «Enviar» sends `{kind:'fill', blanks:[a,b]}` only when both are filled. | component |
| M05b-AC03 | Given an ordering question, when the student moves item 3 up with the button, then the order and the announced position update; the request carries the final `itemIds`. | component |
| M05b-AC04 | Given a matching question, when the student taps left A and right X, then both show pair 1; tapping A again undoes it; «Enviar» is enabled only with every left item paired. | component |
| M05b-AC05 | Given a math_procedure with `allowPhoto`, then the step editor and «Enviar foto del cuaderno» are shown; sending 2 steps sends `{kind:'steps', steps:[…]}`. | component |
| M05b-AC06 | Given a photo answer, when the student crops and taps «Usar foto», then one `answer_photo` upload is made with a JPEG ≤ 2048 px without EXIF, followed by a `photo` turn with that `uploadId`. | integration (mock API) |
| M05b-AC07 | Given a device without on-device Spanish recognition (or a browser without local processing), then no mic is rendered; given one with it, the mic is rendered and permission is requested on the first tap only. | component (mocked capability) + manual |
| M05b-AC08 | Given a dictated answer edited by keyboard, when sent, then `via` is `dictation`. | component |
| M05b-AC09 | Given a screen reader and a keyboard, then every control in this spec can be completed without drag. | component (a11y) + manual |
| M05b-AC10 | Given any control, then no log event contains answer text, steps, pairs, or photo data. | unit (logger scrubbing) |
| M05b-AC11 | Given a question in an English topic and a device with on-device English recognition, then the mic recognizes English and the «ES · EN» switch shows EN; given no English on-device recognizer, no mic is shown for that question. | component (mocked capability) + manual |

## Out of scope

- A visual (2D) math editor (decision A: text with preview); may come later on web only.
- Dictation through cloud services (Apple/Google servers or the browser's online recognition).
- Reading the student's handwriting on the device: the server grades the photo.
- `read_aloud` questions (FE-ANS-08, Phase 2).

## Dependencies (Developer B)

Delivered in JoseDanielRojas/tutoria#15 (not merged yet):
- [x] `TurnInput` `fill`, `order`, `match`, `steps`, `photo`; `UiQuestion` `blanks`, `items`, `matchTargets`, `allowPhoto`, `allowDictation`; `POST /v1/uploads` `answer_photo`.

Requested (contract changes, reviewed by both developers):
- [ ] **Which blanks are math:** proposed `UiQuestion.blankKinds?: ('text' | 'math')[]` (same length as `blanks`), so the keypad opens only on math blanks (M05b-R03).
- [ ] **Answer language** (M05b-R14): `language` (`es` | `en`) on `UiQuestion` and `AssessmentQuestion`, the language the student should answer in (requested together with M05's language marks).
- [ ] **First wrong step** of a math procedure in `grading.result`: proposed optional `firstErrorIndex` (the grader already computes it), to highlight that step (M05b-R10).

## Decisions

- **Matching by taps**, without drag lines (product decision, 2026-12-14).
- **Dictation on-device only**; no mic where it is not available (product decision, 2026-12-14).
- **English is taught** (user, 2026-12-14): dictation recognizes English in English answers, with an «ES · EN» switch; the subject-based fallback applies until questions carry their language (Developer A's call).
- **Math as plain text with a live preview** (decision A, 2026-12-14).
- Ordering drag is built on Reanimated + Gesture Handler (already installed), no drag library (Developer A's call).
- The «Más» keypad panel starts with: ^ (power), sqrt, %, <, >, ≤, ≥, π (Developer A's call; to check with Jose for secondary).

## Open questions

- Keypad content for secondary and advanced levels (beyond the «Más» panel): for Jose (pedagogy).
