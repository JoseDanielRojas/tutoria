# M07 Student progress: frontend

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José), Jose (approves, per specs/README.md)
Scope refs: ALCANCE §3 (M7 Dominio y avance), §13 AC «cubrimiento (visto / evaluado / dominado) y temas a reforzar» · System spec refs: FE-STU-01, FE-STU-02, X01-R08, X01-R09, BE-ENG-01..04
Backend contract: JoseDanielRojas/tutoria#16 (`packages/contracts/src/progress`)
Design refs: `DESIGN.md` (cover tiles, coverage bars), `specs/features/X01-frankie-brand/`, `specs/features/M07-progress/mockup.html`

> **Slice:** what the **student** sees of their own mastery, on the surfaces X01 already defines (Hoy, Materias, topic page) plus a «Mi progreso» view per subject. Guardian reports (FE-RPT, coverage cards, conversations) are **M11**; streak and weekly goal are **M08**.

---

## Problem and goal

The engine tracks mastery per pillar (score, status, next review), but a child cannot act on a 0-100 estimate, and an estimate with little evidence moves a lot. The student needs to know, in plain words, what they already master, what to reinforce now, and what is next, so they choose to practice the right thing.

**Success:** on Hoy and in Materias, a student sees what to reinforce and practices it in one tap; on a topic they understand each pillar's state and what it takes to master it; and they can look back at how they advanced. No screen shows a mastery number.

## Users and scenarios

1. **Reinforce from Hoy.** Sofía sees «Comparar fracciones · Para reforzar» in the «Para reforzar» rail and taps «Practicar».
2. **Browse a subject.** In Materias → Matemáticas each topic cover shows a pillar bar and «✓ Dominado», «En progreso», «↻ Para reforzar» or «Nuevo».
3. **Topic page.** In «Fracciones» she reads that pillar 1 is mastered («Repásalo el viernes para no olvidarlo») and pillar 2 needs more evidence.
4. **My progress.** In «Mi progreso» she sees 9 seen, 7 assessed, 5 mastered of 12, and the pillars to reinforce.
5. **How I advanced.** In «Cómo avancé» she sees «Dominaste Qué es una fracción · hoy · simulacro».

## Requirements

| ID | Requirement (EARS) | Priority |
|---|---|---|
| M07-R01 | **Words only** (product decision A): student screens shall show mastery as a state word with an icon (✓ Dominado, En progreso, ↻ Para reforzar, Nuevo / Sin ver), never the 0-100 score, and never color alone. | Must |
| M07-R02 | **Pillar bars** shall count pillars (mastered, assessed, seen, not seen) and never draw a score; each bar has a sentence label («5 de 12 pilares dominados»). | Must |
| M07-R03 | **Hoy, «Para reforzar»** (X01-R08): the objectives with status `needs_reinforcement` from `GET /v1/students/:id/mastery`, in the order the API returns them (the client never ranks content), each with its topic and subject and «Practicar», which starts a practice assessment on that topic (M06). Hidden when empty. | Must |
| M07-R04 | **Hoy, «Mis materias»**: each subject from `GET /v1/students/:id/progress` with «n de m pilares dominados» and its pillar bar; «Todavía sin empezar» when nothing is seen. | Must |
| M07-R05 | **Materias → subject** (X01-R09): under each topic cover, the topic's pillar bar and one state chip: all pillars mastered → «✓ Dominado»; any to reinforce → «↻ Para reforzar»; none seen → «Nuevo»; otherwise «En progreso». | Must |
| M07-R06 | **Topic page:** each pillar with its number, title, state chip and one plain line: mastered with a next review → «Repásalo el <día> para no olvidarlo» (or «Toca repasarlo hoy» when due); in progress and assessed → «Con dos evaluaciones buenas en días distintos lo dominas»; in progress, not assessed → «Haz una evaluación para ver cómo vas»; to reinforce → «Vale la pena practicarlo hoy»; not seen → «Lo vemos en una próxima clase». Dates in the family timezone. | Must |
| M07-R07 | **Mi progreso** (per subject, from the topic page and the subject screen): counts seen, assessed and mastered of the total from `SubjectProgress`, the coverage bar with patterns (solid mastered, hatched assessed, outline seen) and its legend, the list of pillars to reinforce, and «Cómo avancé». | Must |
| M07-R08 | **Cómo avancé:** a timeline, newest first, built from `GET /v1/students/:id/mastery-history`, showing only state changes of the subject's pillars: «Empezaste <topic>» (first evidence), «Dominaste <pillar>», «<pillar> pasó a para reforzar», «Toca repasar <pillar>» (`decay`), each with its date and source in words (clase, práctica, simulacro). No score chart (product decision). | Must |
| M07-R09 | Progress data shall refresh after a session ends and after an assessment is submitted (query invalidation), and on screen focus at most once a minute. | Must |
| M07-R10 | Loading, empty («Todavía no hay avance: empieza una clase»), error and offline states; text from i18n («tú»); bars and chips announce their sentence to screen readers; targets ≥ 44 pt / 48 dp. | Must |
| M07-R11 | The app shall not log pillar or topic titles; only ids, counts and statuses (M01-R18). | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| M07-AC01 | Given any M07 screen and mastery data with scores, then no score number is rendered or announced. | component |
| M07-AC02 | Given a topic with 4 pillars (2 mastered, 1 to reinforce, 1 not seen), then its chip is «↻ Para reforzar» and its bar label is «2 de 4 pilares dominados». | unit (chip rules) + component |
| M07-AC03 | Given an objective to reinforce, when the student taps «Practicar» on Hoy, then a practice assessment starts for its topic. | component (mock API) |
| M07-AC04 | Given each pillar state and date case, then the topic page shows the line of M07-R06, with the day in the family timezone. | unit (line rules) |
| M07-AC05 | Given a history with a pillar that went in progress → mastered and another that decayed, then «Cómo avancé» shows «Dominaste …» and «Toca repasar …», newest first, and no score. | unit (timeline builder) + component |
| M07-AC06 | Given a submitted assessment, when the student returns to Hoy, then the progress queries were refetched. | component |
| M07-AC07 | Given a screen reader, then each bar reads its sentence and each chip its word. | component (a11y) |

## Out of scope

- Guardian progress views, coverage cards, alerts and conversations (M11, FE-RPT-01..03, FE-ALR-01).
- Streak, weekly goal ring and badges (M08, FE-STU-03).
- Showing mastery numbers to secondary or advanced students (decision A; may become option C later).

## Dependencies (Developer B)

Delivered in JoseDanielRojas/tutoria#16 (not merged yet):
- [x] `GET /v1/students/:id/progress`, `GET /v1/students/:id/mastery?subjectId`, `GET /v1/students/:id/mastery-history?objectiveId`.

Requested (contract change, reviewed by both developers):
- [ ] **History per subject, newest first:** `mastery-history` returns the oldest 500 events of the whole student, so «Cómo avancé» of one subject can miss the latest changes. Proposed: `subjectId` filter, newest first, and paging (`before`, `limit`); or only status-change events.

## Decisions

- **Students see words, not numbers** (product decision A, 2026-12-14).
- **A timeline of achievements instead of a score chart** (product decision, 2026-12-14).
- **Pillar lines on the topic page** explain what is missing, from the engine's mastery rule (Developer A's call; copy is a draft for Jose).

## Open questions

- Copy of the pillar lines and the timeline: for Jose (pedagogy, tone).
