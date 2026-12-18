# M05 Tutoring session: frontend

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José), Jose (approves, per specs/README.md)
Scope refs: ALCANCE §3 (M5 Tutor), §7 (session, pillar cycle, help, read-aloud), §10 (privacy, safety) · System spec refs: FE-SES-01..11, FE-ANS-01, FE-ANS-02, FE-ANS-03 (text only), FE-NAV-03, FE-X-05..08, X01-R11 (`TutorAvatar`), BE-TUT-01..05, BE-SAF-02..04
Backend contract: JoseDanielRojas/tutoria#15 (`packages/contracts/src/tutoring/{sessions,turns,ui-components}.ts`)
Design refs: `DESIGN.md` (Tutoring session, Pillar row, Help buttons, Answer controls), `specs/features/X01-frankie-brand/`, `specs/features/M05-session/mockup.html`

> **Slice:** this feature spec covers the **frontend** of a tutoring session in `apps/app`: the four-zone screen, streaming, the whiteboard, the pillar row, help, resume, breaks, safety notices, the summary, and the three simplest answer controls. The other answer controls (fill blanks, ordering, matching, math procedure, photo answer) and dictation are **M05b**, a separate spec.

---

## Problem and goal

The class with Frankie is the core of TutorIA: the student learns a topic pillar by pillar, the tutor explains, checks understanding and practices with them. The backend already decides the flow (engine) and streams the tutor's words and components; the app has to turn that stream into a calm, readable class that works on a phone and a tablet, survives a dropped connection, and can be resumed on another device.

**Success:** a student opens a topic, has a full class with Frankie (explanation, check question, feedback, practice, summary) on phone, tablet or web, can ask for help at any moment, can pause and continue later exactly where they left off, and never sees an answer before answering.

## Users and scenarios

1. **Start a class.** Sofía (4.º grado) opens Materias → Matemáticas → «Fracciones» and taps «Empezar clase». Frankie greets her and starts the first pillar.
2. **Explanation.** Frankie explains equivalent fractions. On the phone the whiteboard opens by itself with the formula and the steps, and Frankie's text arrives word by word. Read-aloud is on (grade 1-3 default) so she also hears it.
3. **Check question.** Frankie asks a single-choice question. Frankie's avatar is not on screen. Sofía picks B and taps «Enviar». She sees «¡Correcto!» with a short explanation and the pillar tile turns to understood ✓.
4. **Help.** On the next pillar she does not get it and taps «Dame una pista». Frankie gives a hint; later «Otro ejemplo».
5. **Break.** After several wrong answers Frankie suggests a break. Sofía taps «Descansar» and goes back to Hoy.
6. **Continue elsewhere.** The next day she taps «Continuar» on the family tablet; the class rebuilds with the messages, the pillars and the pending question.
7. **Connection drops** while Frankie is answering. The app reconnects and the turn finishes, without sending her answer twice.
8. **Summary.** All pillars done: she sees three key ideas, her achievement and the next step, and «Hacer la evaluación».
9. **Safety.** Mateo writes something about feeling very sad. Frankie answers with the protocol message, shown calmly with help resources.

## Requirements

| ID | Requirement (EARS) | Priority |
|---|---|---|
| M05-R01 | When the student taps «Empezar clase» on a topic (FE-STU-02) or «Continuar» on Hoy (FE-NAV-03), the app shall call `POST /v1/sessions {studentId, topicId}` (it resumes the open session of that topic if any) and open the session screen with the returned `SessionState`. When the session has no messages yet, the app shall send a `start` turn. | Must |
| M05-R02 | The session screen shall have four zones (FE-SES-01, DESIGN.md): the topic bar (cover, title, subject, «Pausa»), the pillar row, the main area (conversation and whiteboard), and the dock (answer control and help). **Tablet/desktop:** conversation left (≈ 45 %), whiteboard right, dock under the conversation. **Phone:** bar, pillar strip (current tile open, others as numbered stubs), collapsible whiteboard, conversation, dock at the bottom with safe-area padding. | Must |
| M05-R03 | The pillar row shall show each pillar from `SessionState.pillars` with its number, title and status: pending (outline), in progress (open, mint ring, step text and step track), understood (mint ✓ **and** the word), to reinforce (its color **and** the word), skipped. It shall update on `pillar.updated` with a 150-250 ms transition (none with Reduce Motion). Step texts come from i18n per `PillarStep`. | Must |
| M05-R04 | Sending a turn shall `POST /v1/sessions/:id/turns {clientTurnId, input}` and read the SSE response as it arrives, parsing each event with the contract's `TutorEvent`. `message.delta` text is appended to the current tutor message as it streams (FE-SES-03); an event that fails to parse is dropped and logged by name only. | Must |
| M05-R05 | `ui.component` events shall render as soon as they arrive, and only from the event: the app never infers components from the text (FE-SES-04). Unknown component kinds are ignored. | Must |
| M05-R06 | The whiteboard shall render the blocks of the latest `whiteboard` component: markdown, formula (KaTeX), steps, diagram (Mermaid), and image. **Approach A:** on web it renders in the page; on iOS/Android it renders inside one web view per whiteboard. On the phone it opens by itself when a new whiteboard arrives and the student can hide it. A block that fails to render shows its source text instead of breaking the board. | Must |
| M05-R07 | Image blocks (`materialPageId`, optional `crop`) shall show that page of the student's material, cropped, with pinch/zoom (FE-SES-06). Until the backend gives the app a way to get a page's signed URL (see *Dependencies*), the block shows a «Página de tu libro» placeholder. | Must (after [B]) |
| M05-R08 | During the explain and re-explain steps the whiteboard zone shows Frankie (`TutorAvatar`, «explicando») above the blocks. There is **no animated explanation player** in M05 (decision A); the player stays in DESIGN.md for a later spec. | Must |
| M05-R09 | `TutorAvatar` (X01-R11) shall take its state from the session events only: greeting on the first turn, thinking from send until the first delta, explaining while it streams in an explain step, hint after a `hint` help turn, celebrating when a pillar becomes understood or a graded answer is correct, resting on a break, recoverable error on a retryable error, listening otherwise. It is **not rendered** while a question is pending in the verify step (X01-AC08). | Must |
| M05-R10 | The help buttons «No entendí», «Dame una pista», «Otro ejemplo», «Repetir en voz alta» shall always be visible (FE-SES-02). The first three send a `help` turn (`didnt_understand`, `hint`, `another_example`); «Repetir en voz alta» reads the last tutor message with on-device TTS (`expo-speech`) and sends nothing. All four are disabled while a turn streams. | Must |
| M05-R11 | On send, the app shall show the student's bubble at once (optimistic), with a `clientTurnId` (UUID v7) stored until `turn.completed`. A retry of that turn reuses the same id (BE-TUT-02). | Must |
| M05-R12 | The dock shall show the answer control for the pending question: **single_choice** and **multiple_choice** (option cards, multi with checkboxes, «Enviar» → `choice`), **true_false_justify** (two big buttons, then a required «¿Por qué?» field → `choice` with `justification`), **short_answer** and **open_answer** (text area → `text` via keyboard). With no pending question, the dock shows the free text field. Every control validates locally, disables while sending, and shows the result inline (FE-ANS). | Must |
| M05-R13 | For question types not built in M05 (fill_blanks, ordering, matching, math_procedure, photo_answer), the dock shall show the question with a calm note that this kind of answer is coming soon and keep the help buttons, so the student can ask for another example. This is replaced by M05b. | Must |
| M05-R14 | `grading.result` shall show next to the student's answer: «¡Correcto!» or a gentle «Casi» with the tutor's `feedback`, encouraging and never red-cross-heavy (no red at primary level). The correct answer is never shown before the student answers (BE-TUT-05). | Must |
| M05-R15 | «Pausa» in the topic bar shall leave the class and go back to Hoy, with no request: the session stays open and «Continuar» resumes it. A `suggest_break` component shall show the break card (FE-SES-10) with «Descansar» (same as Pausa) and «Seguir un poco más». | Must |
| M05-R16 | A `safety.notice` shall show the protocol message (the tutor's text) with help resources for the kind (`wellbeing`, `personal_data`), styled calmly, not as an error. The app logs only the kind. | Must |
| M05-R17 | A `session_summary` component shall show its up to 3 ideas, the achievement (reward color, celebrations only), the next step, and «Volver a Hoy». `assessment_ready` adds «Hacer la evaluación» (to the M06 assessment route), with a calm «Todavía hay pilares por reforzar» note when `unprepared`. | Must |
| M05-R18 | **Resume and reconnect** (FE-SES-09): entering a session rebuilds the screen from `GET /v1/sessions/:id` (messages with their components, pillars, pending question). When the SSE stream drops before `turn.completed`, the app shall retry the same turn with the same `clientTurnId` with backoff (1 s, 2 s, 4 s, up to 5 tries), then show «Reintentar». A replayed turn (`Idempotent-Replayed`) is rendered without duplicating the student's bubble. | Must |
| M05-R19 | Errors: an `error` event with `retryable` shows «Reintentar» (same `clientTurnId`); not retryable ends the turn with a calm message. `AI_BUDGET_EXCEEDED` shows «Frankie descansa por hoy» and tells the student to ask their guardian; `CONSENT_REQUIRED`, `UNAUTHORIZED` and `DEVICE_REVOKED` go through the central client (M01-R16, M01-R20); `RATE_LIMITED` shows a short wait. | Must |
| M05-R20 | **Primary level:** read-aloud of each completed tutor message is on by default for grades 1-3, with a toggle in the topic bar that persists per student (FE-SES-11); answer options are larger; emoji in option text are allowed. | Must |
| M05-R21 | **Accessibility:** a completed tutor message is announced once (not per token); formulas have a spoken label (KaTeX MathML) on every platform, including inside the web view; the pillar row tiles announce number, title and status; targets follow DESIGN.md (help 56-60 px, options 52-56 px). Text from `packages/i18n` («tú» for students). | Must |
| M05-R22 | The app shall never log or send to Sentry the student's messages or answers, the tutor's text, formulas, question stems or feedback; only ids, event names, counts, statuses and error codes (M01-R18). | Must |
| M05-R23 | The screen shall have loading (rebuilding the session), offline (keeps the typed answer, «Reintentar» when back), and error states. | Must |
| M05-R24 | **English and other language subjects** (ALCANCE: «en Inglés el tutor usa el idioma meta y apoya en español»): read-aloud («Repetir en voz alta» and auto read-aloud) shall speak each part in its own language, with an English voice for English parts and the Spanish voice for the rest. The parts come from language marks in the tutor's text, question stems and whiteboard blocks (see *Dependencies*); until they exist, the app splits the text into sentences and picks the language of each with an on-device word-list detector (es / en), only in topics of a language subject. The UI stays in Spanish. When no English voice is installed, the app uses the Spanish voice and says once «Instala una voz en inglés para escucharlo mejor». | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| M05-AC01 | Given a recorded SSE stream for a turn, when it is fed to the session reducer, then the tutor message text, the components, the pillar statuses and the pending question match the expected state. | unit (reducer) |
| M05-AC02 | Given a stream cut after 3 events, when the client retries, then it sends the same `clientTurnId`, and the replayed events produce one student bubble and one tutor message. | unit + integration (mock server) |
| M05-AC03 | Given a `ui.component` question in the verify step, then `TutorAvatar` is not rendered and the dock shows the matching control; when the student answers, the request is a `choice` input with the selected option ids. | component |
| M05-AC04 | Given a `true_false_justify` question, then «Enviar» stays disabled until a side and a justification are given. | component |
| M05-AC05 | Given a whiteboard with a formula block, then on web the formula is rendered with KaTeX and has a MathML/spoken label; a formula that fails to parse shows its LaTeX text. | component (web) + manual on iOS/Android |
| M05-AC06 | Given a turn streaming, then the four help buttons are disabled; after `turn.completed` they are enabled; «Repetir en voz alta» calls TTS with the last tutor message and sends no request. | component |
| M05-AC07 | Given a session with messages, when the student opens it on another device, then the screen shows the same messages, pillars and pending question as `GET /v1/sessions/:id`. | component (mock API) + e2e |
| M05-AC08 | Given a `safety.notice` `wellbeing`, then the calm notice with resources is shown and the log contains only `{event: 'safety.notice', kind}`. | component + unit (logger) |
| M05-AC09 | Given a `session_summary` and `assessment_ready {unprepared: true}`, then the summary card, «Hacer la evaluación» and the unprepared note are shown. | component |
| M05-AC10 | Given grade 2, then read-aloud is on by default and each completed tutor message is spoken once; given grade 6, it is off. | component |
| M05-AC11 | Given any session flow, then no log or Sentry event contains message text, answers, stems, feedback or LaTeX. | unit (logger scrubbing) |
| M05-AC12 | Given a phone width, then the zones stack as in M05-R02 and the whiteboard opens on a new whiteboard and can be hidden; given a tablet width, conversation and whiteboard are side by side. | component (two widths) + manual |
| M05-AC13 | Given an English topic and the message «Muy bien. Now say: *I like apples*.», when it is read aloud, then «Muy bien.» uses the Spanish voice and the English sentences use the English voice; given a math topic, the whole message uses the Spanish voice. | unit (segmenter) + component (mocked TTS) |

## Out of scope

- **M05b:** fill blanks (math keypad), ordering and matching (drag with button fallback), math procedure, photo answer (reuses the M03 camera), dictation.
- The animated explanation player (Stage, animation bank, timed subtitles): needs a contract and an animation bank; later spec.
- Assessments (M06): «Hacer la evaluación» only navigates to its route.
- Guardian views of the conversation (M11).
- Choosing the Frankie style (X01, already specified).

## Dependencies (Developer B)

Delivered in JoseDanielRojas/tutoria#15 (not merged yet):
- [x] `POST /v1/sessions`, `GET /v1/sessions/:id`, `POST /v1/sessions/:id/turns` (SSE, idempotent by `clientTurnId`), `POST /v1/sessions/:id/end`.
- [x] `TutorEvent`, `UiComponent`, `TurnInput`, `SessionState` in `packages/contracts/src/tutoring`.

Requested (contract change, reviewed by both developers):
- [ ] **Signed URL for a whiteboard image block** (M05-R07). The block carries only `materialPageId`. Proposed `GET /v1/material-pages/:id` → `{ url, urlExpiresAt, width, height }`, callable by the student and the guardian of that family, or a signed `url` + `urlExpiresAt` inside the block (refreshed by `GET /v1/sessions/:id` on resume).
- [ ] **Language marks** (M05-R24): a way to know which parts of the tutor's text, question stems and whiteboard blocks are in English (or another target language). Proposed: an inline mark the prompt asks the model to use and the server validates, e.g. `:en[I like apples]`, plus `language` (`es` | `en`) on `UiQuestion` for the answer language (used by M05b dictation).

## Decisions

- **No animated explanation player in M05:** Frankie and the whiteboard explain (product decision, 2026-12-14).
- **«Pausa» button** in the topic bar for the student; it leaves without ending the session (product decision, 2026-12-14).
- **Whiteboard as a web view** (KaTeX, Markdown, Mermaid) on native, rendered in the page on web (decision A, 2026-12-14).
- **The phone whiteboard opens by itself** on a new whiteboard and can be hidden (Developer A's call, shown in the mockup).
- **English topics:** read-aloud speaks English parts with an English voice; a sentence-level detector is the fallback until the backend marks the language (Developer A's call, 2026-12-14; English as a subject confirmed by the user).
- **Dictation moves to M05b** with the other inputs that need native modules (Developer A's call).
- **Unsupported question types** show a «coming soon» note in M05 (Developer A's call); M05 alone is not pilot-ready, M05b is.

## Open questions

- Help resources for `safety.notice` in Costa Rica (who to talk to, which phone lines) and their exact copy: for Jose (safety, minors).
- Copy for «Frankie descansa por hoy» when the family's AI budget is used up: for Jose (money).
