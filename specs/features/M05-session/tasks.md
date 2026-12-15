# M05 Tutoring session: frontend tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]**. Each task names the requirements it covers and its test.

## Prerequisites
- [ ] 0a. **[B]** Tutoring contracts and endpoints. In review: JoseDanielRojas/tutoria#15. Until merged, tasks use recorded streams validated by the #15 schemas.
- [ ] 0b. **[B]** Signed URL for whiteboard image blocks (see spec *Dependencies*).
- [ ] 0c. M01 task 1b (API client with student tokens) and M03 task 1 (TanStack Query).

## Tasks
- [ ] 1. Session reducer and recorded-stream fixtures (`src/api/mocks/m5.ts`), including avatar state — covers M05-R03..R05, R09, R11, R14, R18, test: `src/features/session/session-reducer.test.ts` (M05-AC01).
- [ ] 2. SSE client over `expo/fetch` and the turn runner (retries, same `clientTurnId`, replays) — covers M05-R04, R11, R18, R19, test: `sse.test.ts`, `turn-runner.test.ts` (M05-AC02) + manual stream check on iOS/Android/web.
- [ ] 3. Session screen shell: routes, entry points, top bar with «Pausa», pillar row, conversation, phone/tablet layouts, loading/offline/error — covers M05-R01..R03, R15, R23, test: component (M05-AC07, M05-AC12).
- [ ] 4. Whiteboard (web + native web view), inline math, Markdown, Mermaid; image placeholder (new dependencies, asked first) — covers M05-R06..R08, R21, test: component (M05-AC05) + manual on devices.
- [ ] 5. Dock: help bar, read-aloud (with language segments for English topics), free text, and the answer controls (choice, true/false + justification, short/open answer, coming soon) — covers M05-R10, R12, R13, R20, R24, test: component (M05-AC03, M05-AC04, M05-AC06, M05-AC10, M05-AC13), `speak-segments.test.ts`.
- [ ] 6. Grading result, safety notice, break card, summary and assessment-ready cards — covers M05-R14..R17, test: component (M05-AC08, M05-AC09).
- [ ] 7. **After 0b:** whiteboard image blocks with crop and pinch/zoom — covers M05-R07, test: component.
- [ ] 8. Accessibility and logging pass — covers M05-R21, R22, test: component a11y + logger scrubbing (M05-AC11).
