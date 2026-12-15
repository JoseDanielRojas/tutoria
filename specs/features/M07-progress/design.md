# M07 Student progress: frontend design

Companion to `spec.md`. Contracts: JoseDanielRojas/tutoria#16 (`packages/contracts/src/progress`).

## Approaches considered

**What the student sees**
- **A. Words and icons only (chosen).** No mastery number anywhere for students. Consistent with X01-R12 (no estimate shown as a grade).
- B. Numbers for everyone («72»). Read as a school grade by young students; noisy with little evidence.
- C. Words in primary, numbers marked «estimado» in secondary/advanced. Two presentations of the same data; possible later.

**History**
- **Timeline of state changes (chosen):** «Dominaste…», «pasó a para reforzar», «Toca repasar…».
- Score line chart (FE-RPT-02 style): needs numbers; stays a guardian view in M11.

**Building it:** one sensible way. Pure functions derive chips, lines, bars and the timeline from the contract data; screens only render them.

## Where it shows

| Surface | Screen (owner) | M07 adds |
|---|---|---|
| Hoy | `student/(tabs)/index` (X01-R08) | «Para reforzar» rail data, «Mis materias» counts and bars |
| Materias | `student/(tabs)/subjects` → subject (X01-R09) | topic bar + state chip under each cover |
| Topic page | topic detail (X01-R09) | pillar list with chips and lines; «Mi progreso» link |
| Mi progreso | new `student/progress/[subjectId].tsx` | counts, coverage bar, to reinforce, «Cómo avancé» |
| Cómo avancé | new `student/progress/[subjectId]/history.tsx` | timeline |

## Data flow

| Need | Call | Query key |
|---|---|---|
| Subject counts | `GET /v1/students/:id/progress` | `['progress', studentId]` |
| Pillars of a subject (or all) | `GET /v1/students/:id/mastery?subjectId` | `['mastery', studentId, subjectId?]` |
| History | `GET /v1/students/:id/mastery-history` | `['mastery-history', studentId]` |

- Invalidated on `turn.completed` with `sessionStatus: 'completed'` (M05) and after `POST /v1/assessments/:id/submit` (M06); `staleTime` 60 s.
- Topic covers need the pillars grouped by `topicId`: one `mastery?subjectId` call per subject screen.

## Pure functions (`src/features/progress/`)

- `topicState(objectives)`: `mastered | to_reinforce | new | in_progress` (M07-R05 rules, in that order of precedence: any to reinforce wins over the rest, then all mastered, then none seen).
- `pillarCounts(objectives)`: `{ total, seen, assessed, mastered }` (seen = `seenInSession || evidenceCount > 0`).
- `pillarLine(objective, now, timezone)`: the M07-R06 line key and its date parameter (`date-fns-tz`).
- `timeline(events, objectives, subjectId)`: filters to the subject's objectives, keeps the first event per objective («Empezaste» at topic level, once per topic) and events whose `statusAfter` differs from the previous status of that objective, maps `source` to words, sorts newest first.
- `barLabel(counts)`: «5 de 12 pilares dominados».

Each is unit-tested with fixtures validated by the #16 schemas.

## Components (new or extended)

`MasteryChip` (word + icon per state), `PillarBar` (count segments, sentence label), `CoverageBar` (three patterns + legend, shared later with M11), `PillarRow` (topic page), `ReinforceCard` (Hoy rail), `ProgressCounts`, `Timeline` / `TimelineEvent`. `SubjectTile`'s `MasteryIndicator` (X01) becomes `PillarBar` + label.

## Copy samples (es-CR, «tú», drafts for Jose)

- Chips: «✓ Dominado» · «En progreso» · «↻ Para reforzar» · «Nuevo» / «Sin ver».
- Lines: «Repásalo el viernes para no olvidarlo.» · «Toca repasarlo hoy.» · «Con dos evaluaciones buenas en días distintos lo dominas.» · «Haz una evaluación para ver cómo vas.» · «Vale la pena practicarlo hoy.» · «Lo vemos en una próxima clase.»
- Timeline: «Empezaste Fracciones» · «Dominaste Qué es una fracción» · «Comparar fracciones pasó a para reforzar» · «Toca repasar Números grandes».
- Empty: «Todavía no hay avance: empieza una clase.»

## Risks

- **History limit:** the endpoint returns the oldest 500 events of the student; a long-time student's recent changes can be missing until the subject filter / newest-first change lands. Fallback: request per objective for the subject's pillars (many calls) only when the 500 limit is hit.
- **Mastery rule wording:** the lines restate the engine rule (BE-ENG-02); if the rule changes, the copy must follow.
- **#16 not merged:** built against mocks validated with the #16 schemas.
