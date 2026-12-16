# M05 Tutoring session: frontend design

Companion to `spec.md`. Contracts: JoseDanielRojas/tutoria#15 (`packages/contracts/src/tutoring/*`).

## Approaches considered

**Explanation**
- **A. Frankie and the whiteboard (chosen).** During explain/re-explain the whiteboard shows `TutorAvatar` («explicando») above the blocks, the text streams in the conversation, and read-aloud speaks it. Works with the contract as it is.
- B. The animated explanation player from DESIGN.md (Stage, animation bank, timed subtitles). Needs a new `UiComponent`, an animation bank produced by someone, and TTS timing. Deferred to its own spec.

**Formulas, Markdown and diagrams**
- **A. Whiteboard as web content (chosen).** Web: KaTeX and Markdown render in the DOM. iOS/Android: the same component runs in one web view per whiteboard, as an Expo DOM component (`'use dom'`, on Expo's own `@expo/dom-webview`, no extra package; Developer A's call in task 4, 2026-12-16, replacing a hand-built `react-native-webview` shell). Messages are native text; a message with inline math renders in a small web view. Exact math on every platform; Mermaid works on native too.
- B. All native, math drawn as SVG. Needs `react-native-svg`, whose install was declined; ruled out.
- C. The server renders formulas to images. Extra backend work, slower turns, blurry zoom; ruled out.

**Streaming:** `expo/fetch` (streaming body on iOS, Android and web; ships with Expo, no new dependency) plus a small SSE line parser of our own. One sensible way.

**State:** a pure reducer `sessionReducer(state, event)` over `SessionState` + `TutorEvent` + local actions (send, retry, hide board). Resume, reconnect and replays are unit-tested without a server. One sensible way.

## Routes (Expo Router)

```
src/app/student/session/[id].tsx     The session screen (full screen, outside the tabs)
```

Entry points call `POST /v1/sessions` and then `router.replace('/student/session/<id>')`: the topic detail («Empezar clase», FE-STU-02) and `ContinueLearningCard` on Hoy (FE-NAV-03). «Pausa» and «Volver a Hoy» go to `/student`.

## Screen structure

```
SessionScreen
├─ SessionTopBar        cover, title, subject, read-aloud toggle (primary), «Pausa»
├─ PillarRow            tiles (tablet) / stubs + open current tile (phone)
├─ main
│  ├─ Conversation      messages (student, tutor, system_event), grading results, notices, cards
│  └─ Whiteboard        TutorAvatar (explain steps) + blocks; collapsible on phone
└─ Dock
   ├─ AnswerControl     ChoiceAnswer | TrueFalseAnswer | TextAnswer | ComingSoonAnswer | FreeText
   └─ HelpBar           4 buttons
```

Layout switches at the tablet breakpoint (FE-X-06): side by side ≥ 768 px wide, stacked below.

## Data flow

| Step | Call | Contract |
|---|---|---|
| Open or resume | `POST /v1/sessions {studentId, topicId}` | `CreateSessionRequest` → `SessionState` (201 new / 200 resumed) |
| Rebuild | `GET /v1/sessions/:id` | `SessionState` |
| Turn | `POST /v1/sessions/:id/turns {clientTurnId, input}` → SSE | `TurnRequest` → `TutorEvent`* |
| End (after the summary) | `POST /v1/sessions/:id/end` | `SessionState` |

- **SSE client** (`src/features/session/sse.ts`): `expo/fetch` with `Accept: text/event-stream`, auth headers from the API client (student tokens, single refresh, M01-R20), reads `response.body` chunks, splits on blank lines, yields `{event, data}`; each is parsed with `TutorEvent.safeParse`.
- **Turn runner** (`turn-runner.ts`): owns the in-flight turn. Generates the `clientTurnId` (UUID v7 from a small util over a secure random source), dispatches `send`, pipes events into the reducer, and on a dropped stream retries with the same id (1, 2, 4, 8, 16 s; then `failed` with «Reintentar»). `Idempotent-Replayed: true` marks the replay so the reducer does not add a second student bubble.
- **Reducer** (`session-reducer.ts`): pure; state = `SessionState` + `{ streaming: {turnId, text} | null, board: {blocks, open}, avatar: AvatarState, pendingTurn, lastGrading, notices }`. `turn.completed` folds the streamed text into `messages` and sets `pendingQuestion` from the last question component (its id must match `pendingQuestionId`).
- **Avatar state** is derived in the reducer from the events (M05-R09), never from text.
- **Read-aloud:** `expo-speech` on each `turn.completed` when the toggle is on; stops when the student sends or leaves. The toggle is stored per student in local preferences.
- **Languages (M05-R24):** `speakSegments(text, subjectCode)` splits the text into segments with a language: from `:en[…]` marks when present; otherwise, in topics of a language subject (`english`, later others), a pure sentence-level detector (common-word lists for es and en, ties go to Spanish) labels each sentence. Each segment is spoken in order with `Speech.speak(text, { language })` (`es-CR`/`es-419`/`es-ES`, `en-US`/`en-GB`, the first installed). Marks are stripped before rendering. Unit-tested with mixed fixtures.
- **Query keys:** `['session', id]` (TanStack Query, added by M03 task 1); invalidated on `turn.completed` only when the screen re-mounts.

## Whiteboard (approach A)

- `Whiteboard.tsx` is an Expo DOM component (`'use dom'`): in the page on web, in one web view on iOS/Android (`dom={{ matchContents: true }}` sizes it to its blocks). KaTeX, markdown-it and Mermaid live only in its bundle, never in the native one. Blocks come in as props; the component gets UI text as props too, since it has no i18n of its own.
- `board-html.ts` turns blocks into HTML: Markdown via `markdown-it` with HTML off and links and images rendered as their text only, formulas via `katex.renderToString({ output: 'htmlAndMathml', throwOnError: true, trust: false, strict: 'ignore' })`, steps as an ordered list. `strict: 'ignore'` keeps KaTeX from writing formulas to the console (M05-R22).
- Diagrams: `mermaid` loaded lazily on the first diagram, `securityLevel: 'strict'`, `logLevel: 'fatal'`, themed with our tokens; the source shows until it renders and if it fails.
- Images (task 7): `<img>` with the crop as CSS; a «Página de tu libro» placeholder until then.
- Inline math: `math-spans.ts` finds `\(…\)`, `$…$` (pandoc rule, so prices stay text), `\[…\]` and `$$…$$` with no dependency. A finished tutor message with math renders in `MathText` (a DOM component: KaTeX span on web, small web view on native); while it streams, and when it has no math, it stays native text.
- Fallbacks: a formula or span that fails to parse shows its LaTeX text in a monospace style.
- Accessibility: KaTeX MathML gives screen readers the formula, on web and inside the web view.
- Tests: `board-html.test.ts` checks the HTML (M05-AC05); component tests replace the two DOM components with their props as text (`jest.setup.js`), since Jest cannot run a web view.

## Components (new)

`SessionTopBar`, `PillarRow` (+ `PillarTile`, `PillarStub`), `Conversation`, `TutorMessage`, `StudentMessage`, `GradingResult`, `SafetyNotice`, `BreakCard`, `SummaryCard`, `Whiteboard` and `MathText` (DOM components), `BoardPanel`, `HelpBar`, `ChoiceAnswer`, `TrueFalseAnswer`, `TextAnswer`, `ComingSoonAnswer`. `TutorAvatar` comes from X01. Presentational parts in `src/components/session/`, the screen, reducer and turn runner in `src/features/session/`.

## Copy samples (es-CR, «tú», drafts for Jose)

- Step texts: diagnose «Veamos qué sabes» · explain «Explicando» · verify «Comprobando» · reexplain «Otra forma de verlo» · guided_practice «Practicamos juntos» · independent_practice «Ahora tú» · done «Listo».
- Correct: «¡Correcto!» · Not yet: «Casi. Mira esto:» (then the tutor's feedback).
- Break: «¿Descansamos un ratito?» / «Llevas un buen rato pensando. Toma agua, estírate, y cuando vuelvas seguimos justo aquí.»
- Coming soon: «Este tipo de respuesta llega pronto. Pídele a Frankie otro ejemplo.»
- Budget: «Frankie descansa por hoy. Cuéntale a tu encargado.»

## Risks

- **New dependencies** (approved 2026-12-16): `katex` 0.19, `markdown-it` 15 (+ `@types/markdown-it`), `mermaid` 12 (lazy). No `react-native-webview`: Expo DOM components use `@expo/dom-webview`, which ships with `expo`. A secure random source for UUID v7 (e.g. `expo-crypto`) only if Hermes lacks `crypto.getRandomValues`.
- **Web view cost on native:** one per whiteboard and one per finished message with math; messages with many formulas may feel slow on low-end Android. Mitigation: math renders only once a message is complete; measure on a low-end device (manual check of task 4).
- **Streaming on native:** `expo/fetch` streaming must be verified on iOS and Android in task 2 before the rest is built on it.
- **Model Markdown:** HTML is disabled and links are not clickable, so model output cannot inject content.
- **Image blocks** wait on the signed-URL endpoint; the placeholder ships first.
- **#15 and #8 are not merged:** the reducer and screen are built against recorded streams validated with the #15 schemas.
