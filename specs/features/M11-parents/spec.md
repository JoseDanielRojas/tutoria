# M11 Parent dashboard: frontend

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José), Jose (approves, per specs/README.md)
Scope refs: ALCANCE §3 (M11 Panel de padres: cubrimiento, avance, alertas, resumen semanal), §13 AC «el panel muestra cubrimiento por materia (vistos, evaluados, dominados) y temas a reforzar» · System spec refs: FE-RPT-01, FE-RPT-02, FE-RPT-03, FE-ALR-01, BE-SAF-02, BE-SAF-05, BE-NOT-01..03
Backend contract: JoseDanielRojas/tutoria#16 (`packages/contracts/src/progress`), JoseDanielRojas/tutoria#18 (`safety`, `notifications`)
Design refs: `DESIGN.md`, `specs/features/X01-frankie-brand/`, `specs/features/M07-progress/` (chips, bars), `specs/features/M11-parents/mockup.html`

> **Slice:** what the guardian sees of each child: Inicio (safety alerts, the week, exams, what to reinforce, subjects), subject and topic detail with the reason in words, Frankie's lessons with summaries, read-only conversations, and **notifications when the child starts and finishes studying** with a «Cómo le fue» view. Settings (FE-SET-01) and the weekly email (phase 2) are not here.

---

## Problem and goal

The guardian app centers on assigning study, seeing how each child advances, and seeing what Frankie teaches them (product priority). Guardians also want to know when their child studies and how well the time was used, without reading every message.

**Success:** in under a minute a guardian knows how each child is doing, what to reinforce (and assigns practice in one tap), how ready they are for the next exam, and, right after a study session, how it went.

## Users and scenarios

1. **Glance.** Ana opens Inicio: 82 of 120 minutes, 5 days in a row, Math exam Thursday «2 de 3 temas listos», «Comparar fracciones» to reinforce → «Asignar práctica».
2. **Study notifications.** 4:01 pm «Sofi empezó a estudiar · Matemáticas»; 4:25 pm «Sofi terminó de estudiar · Matemáticas · 24 min» → «Clase terminada»: advanced in one pillar, struggled with another, next step.
3. **Why.** In Fracciones she reads that pillar 2 is «Para reforzar» because it was hard in two practices in a row.
4. **Content.** In «Clases» she reads summaries of what Frankie taught this week and opens one conversation.
5. **Safety.** A red card on Inicio: «Frankie notó algo que conviene conversar», with guidance, and she marks it reviewed.

## Requirements

| ID | Requirement (EARS) | Priority |
|---|---|---|
| M11-R01 | **Words, not scores** (product decision A): guardian screens show mastery with the M07 chips (✓ Dominado, En progreso, ↻ Para reforzar, Sin ver) and the reason in words; no 0-100 score, no score chart. Pillar bars count pillars (M07-R02). | Must |
| M11-R02 | **Inicio** (FE-RPT-01), per student (switcher when > 1), in this order: open safety alerts (M11-R08); «Esta semana» (`weeklyMinutes` / `weeklyGoalMinutes`, `streakDays`); «Exámenes próximos» from `alerts.upcomingExams` as «n de m temas listos» and the missing topics, with the plan's mock exam when there is one (M08); «Para reforzar» from `alerts.pillarsToReinforce` (first 3, «Ver todos»), each with «Asignar práctica» (opens the M08 assign form prefilled: practice, that topic and pillar, next free slot); «Mis materias» with the coverage bar per subject. | Must |
| M11-R03 | **Subject detail** (FE-RPT-02): counts seen / assessed / mastered of total and the patterned coverage bar (M07 `CoverageBar`), each topic with its chip and «n de m pilares dominados», and recent changes as a timeline (M07-R08 builder). | Must |
| M11-R04 | **Topic detail:** source of the topic (material and pages, from M03), and each pillar with its chip and an evidence line in words, derived from `ObjectiveMastery` and the mastery history: mastered → «2 evaluaciones buenas en días distintos. Próximo repaso: <día>»; in progress → «Vista en clase, 1 evaluación buena. Falta otra en otro día» / «Vista en clase, sin evaluar todavía»; to reinforce → «Le costó en <n> prácticas seguidas» plus the misconception in plain language when available (see *Dependencies*); not seen → «Está en el plan del <día>» or «Todavía no lo ve». «Asignar práctica» on pillars to reinforce or in progress. | Must |
| M11-R05 | **Clases** («Lo que Frankie le enseña», FE-RPT-03): sessions newest first from `GET /v1/students/:id/conversations` (paged with `before`), each with topic, subject, date, duration and `summary` («Resumen en preparación» while null), and «Ver conversación». | Must |
| M11-R06 | **Conversation** (FE-RPT-03): read-only transcript from `GET /v1/sessions/:id/transcript`, rendered with the M05 components (whiteboard, questions, feedback) in read-only mode; a banner «Solo lectura · <nombre> sabe que usted puede ver sus clases». Answer keys never appear (BE-TUT-05). | Must |
| M11-R07 | **Study notifications** (product request): the guardian gets a push when a child starts studying (session, practice or mock exam) and when they finish (completed, or 30 min without activity), on by default and each switchable in notification preferences. Push text carries only the child's name, the subject and the minutes: «Sofi empezó a estudiar · Matemáticas», «Sofi terminó de estudiar · Matemáticas · 24 min. Toque para ver cómo le fue». During quiet hours the start notice is not sent and the finish notice arrives when quiet hours end. (See *Dependencies*.) | Must |
| M11-R08 | **«Cómo le fue»** (opened by the finish notification and from Clases): duration, pillars worked, «Avanzó» (status changes up), «Le costó» (pillars to reinforce or wrong answers), the session summary and «Sigue»; for a practice or mock exam, «n de m preguntas bien» and the pillar changes; actions «Asignar práctica» and «Ver conversación». Words only (M11-R01). | Must |
| M11-R09 | **Safety alerts** (FE-ALR-01): open alerts from `GET /v1/safety-alerts?studentId&status` appear first on Inicio with a red card, a gentle title per category («Frankie notó algo que conviene conversar»), when it happened, guidance text approved by Jose (what to do, help resources in Costa Rica), the flagged excerpt only after «Ver lo que escribió», and «Marcar como revisada» (`PATCH /v1/safety-alerts/:id`). A `safety` push deep-links here. | Must |
| M11-R10 | **The student knows** (product decision): the student profile setup and the first student session show «Tu encargado puede ver tus clases y recibe un aviso cuando empiezas y terminas de estudiar», and Ajustes keeps it visible. | Must |
| M11-R11 | **Budget warning** (FE-ALR-01): when the family nears or reaches its AI budget, Inicio shows a card with what happens next, in plain words (see *Dependencies*). | Should |
| M11-R12 | Data refreshes on focus (at most once a minute), after a notification opens the app, and after assigning practice. | Must |
| M11-R13 | Loading, empty («Cuando <nombre> estudie con Frankie, aquí verá su avance»), error and offline states; i18n («usted»); dates in the family timezone; targets ≥ 44 pt / 48 dp; screen readers read bars and chips as sentences. | Must |
| M11-R14 | **Privacy:** the app never logs transcript text, excerpts, summaries, topic or pillar titles; transcripts and alerts are fetched only when opened (reads are audit logged server-side, BE-SAF-05) and are not cached on disk. | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| M11-AC01 | Given mastery data with scores and averages, then no guardian screen renders or announces a number score. | component |
| M11-AC02 | Given an exam with 3 topics, 2 mastered, then Inicio reads «2 de 3 temas listos» and names the missing topic. | unit + component |
| M11-AC03 | Given a pillar to reinforce, when «Asignar práctica» is tapped, then the M08 form opens with practice, that topic and pillar. | component |
| M11-AC04 | Given each mastery case, then the topic detail shows the evidence line of M11-R04. | unit (evidence rules) |
| M11-AC05 | Given a transcript with a question component, then it renders read-only and shows no answer key. | component |
| M11-AC06 | Given a finish notification for a session, when it is opened, then «Cómo le fue» shows the minutes, «Avanzó» and «Le costó» from that session, in words. | component (mock API) |
| M11-AC07 | Given an open safety alert, then it is the first card on Inicio; the excerpt is hidden until «Ver lo que escribió»; «Marcar como revisada» removes it. | component |
| M11-AC08 | Given the student's first session, then the notice of M11-R10 is shown once. | component |
| M11-AC09 | Given any M11 screen, then no log event contains transcript text, excerpts, summaries or titles. | unit (logger scrubbing) |

## Out of scope

- Weekly summary email (BE-NOT-01, phase 2) and WhatsApp (phase 3).
- Settings screens (FE-SET-01): notification toggles live there; M11 only adds the two new types.
- Comparing siblings or other students (never).

## Dependencies (Developer B)

Delivered: progress, mastery, history, alerts, conversations and transcript in JoseDanielRojas/tutoria#16; safety alerts and notifications in JoseDanielRojas/tutoria#18 (not merged yet).

Requested (contract change, reviewed by both developers):
- [ ] **Study notifications:** `NotificationType` gains `study_started` and `study_finished` for the guardian (sessions, practice and mock exams), default on (BE-NOT-02), not counted in the student's `max_notifications_per_day`; quiet hours: drop `study_started`, delay `study_finished`. Data: `studentId`, `sessionId` or `assessmentId`, `subjectId`, `minutes`. Push text without topic or content.
- [ ] **When a study session counts as finished:** completed, or 30 minutes without activity (pause included).
- [ ] **Session result for the guardian:** what changed in one session or assessment: pillars worked and status changes. Proposed: `sessionId` / `assessmentId` on `MasteryHistoryPoint`, or `GET /v1/sessions/:id/result` → `{ minutes, objectives: [{ objectiveId, statusBefore, statusAfter }] }`. Also confirm guardians can read `GET /v1/assessments/:id` results.
- [ ] **Misconceptions in plain language** per pillar (FE-RPT-02), when the tutor detects one.
- [ ] **Family AI budget status** for guardians (used, limit, state) for M11-R11.

## Decisions

- **Guardians see words and the reason, not scores** (product decision A, 2026-12-14).
- **Notifications when the child starts and finishes studying**, with «Cómo le fue» (product request, 2026-12-14).
- **The student is told** the guardian can read their classes and gets these notices (product decision, 2026-12-14).
- On by default; quiet hours drop the start notice and delay the finish one; push text has no topic or content (Developer A's proposal).

## Open questions

- Safety guidance text and Costa Rican help resources (PANI, etc.): Jose.
- Push text privacy (name + subject + minutes): Jose to confirm.
- Copy of evidence lines and «Cómo le fue»: Jose.
