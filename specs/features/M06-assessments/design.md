# M06 Assessments: frontend design

Companion to `spec.md`. Contracts: JoseDanielRojas/tutoria#16 (`packages/contracts/src/assessments`).

## Approaches considered

**Correct answer after a mistake** (pedagogy)
- A. Only the explanation (the contract as it is). The student thinks again; can frustrate, especially in a mock exam where nobody can be asked.
- **B. Show it after answering (chosen).** Practice: with the feedback. Mock exam: in the results review. Never before the answer (BE-TUT-05). Needs `correctAnswer` from the API.

**Mock-exam timer**
- **The student chooses (chosen):** off by default; 15, 30 or 45 minutes on the start screen.
- From the calendar exam: realistic, but needs an exam duration the calendar does not have.

**Building it:** one sensible way. Reuse the M05b answer controls through an adapter to `AnswerInput`, keep server state in TanStack Query, and keep a small local record of the open assessment until the API can find it.

## Routes (Expo Router)

```
src/app/student/assessment/start.tsx        Start screen (params: topicId, mode, eventId?)
src/app/student/assessment/[id].tsx         Question screen (one per screen) + map (mock)
src/app/student/assessment/[id]/results.tsx Results and review
```

Full screen, outside the student tabs, like the session.

## Data flow

| Step | Call | Contract |
|---|---|---|
| Start | `POST /v1/assessments` | `CreateAssessmentRequest` → `Assessment` |
| Load / resume | `GET /v1/assessments/:id` | `Assessment` |
| Save an answer | `PUT /v1/assessments/:id/answers/:questionId` | `AnswerRequest` → `AnswerResponse` |
| Submit | `POST /v1/assessments/:id/submit` | `Assessment` (graded, with `pillars`) |

- **Adapter** `toAnswerInput(turnInput)`: drops `questionId`, keeps `optionIds`/`justification`, `blanks`, `itemIds`, `pairs`, `steps`, `text`/`via`, `uploadId`. Unit-tested for every kind; limits differ from the tutor's (`steps` ≤ 500 chars, ≤ 10 items) and are checked before sending.
- **Query keys:** `['assessment', id]`. A saved answer updates the cached item (`answered`, `response`, `result` for practice) without refetching.
- **Open assessment record:** `{studentId, topicId, mode} → assessmentId` in local storage, written on start and cleared on submit or when `GET` returns a closed status. Replaced by the API lookup when it exists.
- **Server clock offset:** the API client records `serverNow - deviceNow` from the `Date` header of each response; the timer uses `deadlineAt - (deviceNow + offset)`.
- **Auto-submit:** at 0 the app calls submit once (idempotent by `Idempotency-Key`); answers in flight have the server's 30 s grace.

## Screens

1. **Start:** cover, mode label, «8 preguntas · unos 15 minutos», mode note («Ves las respuestas después de cada pregunta» / «Las respuestas se ven al final»), unprepared note, «Con tiempo» switch with 15/30/45 chips (mock only), «Empezar».
2. **Question:** top bar («✕», mode, timer), progress bar (practice) or map grid (mock), «Pregunta n de m», stem, the answer control, «Enviar» (practice) or «◀ Anterior / Guardar ▶» and «Entregar» (mock).
3. **Practice result:** the student's answer marked, the correct one marked in mint with the word «Correcta», «¡Correcto!» or «Casi», feedback, step comments, «Siguiente».
4. **Submit sheet:** unanswered list, «Seguir respondiendo», «Entregar».
5. **Results:** score in the display face, «n de m bien», pillar list with word + icon, review strip (one cell per question, ✓ or «repasar» with a word in its label), next steps. Tapping a cell opens that question's review.

Tablet/desktop: the question in a centered column (max 720 px); the mock map sits in a side column.

## Components (new)

`AssessmentTopBar`, `QuestionProgress`, `QuestionMap`, `QuestionScreen`, `PracticeResult`, `CorrectAnswer` (renders `correctAnswer` per kind, reusing the option/formula renderers), `SubmitSheet`, `CountdownTimer`, `ResultsSummary`, `PillarResultRow`, `ReviewStrip`, `QuestionReview`. In `src/components/assessments/` and `src/features/assessments/`.

## Copy samples (es-CR, «tú», drafts for Jose)

- Unprepared: «Todavía hay pilares por reforzar. Puedes hacerlo igual: así sabemos qué repasar.»
- Practice: «¡Correcto!» · «Casi.» · «La respuesta correcta era:»
- Timer: «Te quedan 5 minutos.» · «Se acabó el tiempo. Entregamos lo que guardaste.»
- Submit: «¿Entregar el simulacro?» · «Te faltan 2 preguntas (5 y 7). Las que no respondas cuentan como no hechas.»
- Close (mock): «¿Salir? Tu avance queda guardado y el tiempo sigue corriendo.»

## Risks

- **Correct answer** depends on a contract addition; until it exists, the practice result and the review show only the feedback.
- **Cross-device resume** depends on the open-assessment lookup; until then, resume works on the same device only.
- **Timer and background:** a backgrounded app does not submit at 0; on return, a save after the deadline is rejected and the app submits then (M06-R12).
- **#16 is not merged:** built against mocks validated with the #16 schemas.
