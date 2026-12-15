# M11 Parent dashboard: frontend design

Companion to `spec.md`. Contracts: JoseDanielRojas/tutoria#16 (`progress`), #18 (`safety`, `notifications`).

## Approaches considered

**What the guardian sees of mastery**
- **A. Words with the reason (chosen).** Same chips as the student, plus evidence in plain words (assessments, last practice, next review, what is hard). One shared language at home; no number to read as a school grade.
- B. Estimated 0-100 scores and a line chart (original FE-RPT-02). More detail, but noisy with little evidence and easy to use as pressure.

**Knowing when the child studies**
- **Push at start and finish, with «Cómo le fue» (chosen, product request).**
- Only a daily or weekly summary: quieter, but the guardian cannot follow the day.

**Layout:** one sensible way: a per-child Inicio that leads with what needs action (safety, exam gaps, what to reinforce), then drill-down screens.

## Screens and routes

| Screen | Route | Notes |
|---|---|---|
| Inicio | `guardian/(tabs)/index.tsx` | student switcher; safety, week, exams, reinforce, subjects |
| Subject | `guardian/reports/[studentId]/subject/[subjectId].tsx` | coverage, topics, timeline |
| Topic | `guardian/reports/[studentId]/topic/[topicId].tsx` | pillars + evidence |
| Clases | `guardian/(tabs)/reports.tsx` | sessions with summaries |
| Conversation | `guardian/reports/session/[sessionId].tsx` | read-only transcript |
| Cómo le fue | `guardian/reports/result.tsx?sessionId|assessmentId` | opened by `study_finished` |
| Safety alert | `guardian/alerts/[alertId].tsx` | guidance, excerpt on demand, mark reviewed |

## Data flow

| Need | Call | Query key |
|---|---|---|
| Week, coverage | `GET /v1/students/:id/progress` | `['progress', studentId]` (shared with M07, M08) |
| Exams, reinforce | `GET /v1/students/:id/alerts` | `['alerts', studentId]` |
| Pillars | `GET /v1/students/:id/mastery?subjectId` | `['mastery', studentId, subjectId]` |
| History | `GET /v1/students/:id/mastery-history` | `['mastery-history', studentId]` |
| Clases | `GET /v1/students/:id/conversations?limit&before` | infinite `['conversations', studentId]` |
| Transcript | `GET /v1/sessions/:id/transcript` | `['transcript', id]`, `gcTime` 0, never persisted |
| Safety | `GET /v1/safety-alerts?studentId&status=open` · `PATCH /v1/safety-alerts/:id` | `['safety-alerts', studentId]` |
| Result | requested endpoint or history filtered by session | `['study-result', id]` |

- Notification deep links (FE-NAV-05): `study_finished` → Cómo le fue; `study_started` → Inicio of that child; `safety` → alert.
- The TanStack Query persister (if any) excludes `transcript`, `safety-alerts` and `study-result`.

## Pure functions (`src/features/reports/`)

- `examReadiness(exam)`: «n de m temas listos» and missing topics (from `topics[].mastered`; never `averageScore`).
- `evidenceLine(objective, history, plan, now, tz)`: the M11-R04 line key and parameters; counts qualifying assessments from history (≥ 80 on different days, BE-ENG-02) without exposing scores.
- `sessionResult(events, sessionWindow)`: worked pillars, status changes up and down.
- `safetyTitle(category)`, `safetyGuidance(category)`: i18n keys (texts approved by Jose).
- Reuses M07 `topicState`, `pillarCounts`, `timeline`, `barLabel`.

Each is unit-tested; a test asserts no output contains a numeric score.

## Components (new)

`StudentSwitcher`, `WeekStats`, `ExamReadinessCard`, `ReinforceCard` (with «Asignar práctica»), `SubjectCoverageCard`, `PillarEvidenceRow`, `LessonSummaryCard`, `TranscriptView` (M05 message and component renderers with `readOnly`), `ReadOnlyBanner`, `SafetyAlertCard`, `SafetyAlertDetail`, `StudyResult`, `BudgetCard`. Reuses M07 `MasteryChip`, `PillarBar`, `CoverageBar`, `Timeline`.

## Copy samples (drafts for Jose)

- «Esta semana» · «82 de 120 minutos de su meta» · «5 días seguidos»
- «Matemáticas · jueves · 2 de 3 temas listos. Falta: Porcentajes.»
- «2 evaluaciones buenas en días distintos. Próximo repaso: viernes.» · «Le costó en 2 prácticas seguidas.»
- «Sofi empezó a estudiar · Matemáticas» · «Sofi terminó de estudiar · Matemáticas · 24 min. Toque para ver cómo le fue.»
- «Avanzó: Qué es una fracción ahora está dominado.» · «Le costó: Comparar fracciones.» · «Sigue: fracciones equivalentes.»
- «Frankie notó algo que conviene conversar» · «Solo lectura · Sofi sabe que usted puede ver sus clases»
- Student: «Tu encargado puede ver tus clases y recibe un aviso cuando empiezas y terminas de estudiar.»

## Risks

- **Requested backend pieces** (study notifications, session result, misconceptions, budget): M11-R07, R08, R11 and part of R04 wait for them; the rest ships with #16/#18.
- **History limit** (oldest 500 events): affects evidence lines and results for long-time students until the M07 ask lands.
- **Notification fatigue:** two pushes per session per child; mitigated by per-type switches and quiet hours.
- **Safety copy** must be approved before release.
