# M07b Achievements: frontend

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José), Jose (approves, per specs/README.md)
Scope refs: ALCANCE §3 (M7 Dominio y avance) · System spec refs: FE-NAV-03 (tab Logros), FE-STU-03 (badges), BE-ENG-05, X01-R14
Backend: JoseDanielRojas/tutoria#16 stores achievements; no endpoint returns them yet (see *Dependencies*)
Design refs: `DESIGN.md`, `specs/features/X01-frankie-brand/`, screens PDF shared with Developer B on 2026-12-28 (page 16)
Builds on: M07 (progress queries and words), X01 (topic covers)

> **Slice:** the student's **Logros** tab: the newest achievement, an album of topics that fills with color, and the list of everything earned. The streak and the weekly goal ring stay in M08. The guardian's recent achievements stay in M11 and can use the same endpoint.

---

## Problem and goal

The server already records what a child achieves, but the Logros tab is empty and no spec covers it: M08 left badges out until there was a contract. A child who struggled with a topic and then mastered it has nowhere to see that it happened.

**Success:** a student opens Logros and sees, in plain words, what they earned by learning. Nothing on the screen pushes for more time, compares them with anyone, or takes back something they earned.

## Users and scenarios

1. **Newest.** Sofía mastered «Décimas y centésimas» yesterday. It is the first thing she sees, and «Ver el tema» opens the topic.
2. **Album.** «Números grandes» is in full color and says «Completo». «Fracciones» has one of its four pieces in color and says «1 de 4».
3. **A hard one.** «Valor posicional» was marked to reinforce. When she masters it, the list says «Superaste Valor posicional · Te costaba y ahora lo dominas», once.
4. **First day.** Mateo has no achievements. He reads what the album is for and goes to his subjects.
5. **A bad day.** Sofía does poorly in a later practice, and a pillar she had mastered goes back to «En progreso». Materias shows it; her album keeps its color.

## Requirements

| ID | Requirement (EARS) | Priority |
|---|---|---|
| M07b-R01 | **Only the four kinds of BE-ENG-05** shall appear, with these words: `objective_mastered` → «Dominaste <pilar>»; `topic_mastered` → «Completaste <tema>»; `hard_topic_overcome` → «Superaste <pilar>» with «Te costaba y ahora lo dominas»; `weekly_goal` → «Cumpliste tu meta de la semana» with its week («Semana del 10 al 16 de mayo»). The client never creates achievements. | Must |
| M07b-R02 | **Newest:** the first card shall show the latest achievement with its topic and when it was earned («hoy», «ayer», or the day), and «Ver el tema», which opens the topic page (M07-R06). A weekly goal has no button. | Must |
| M07b-R03 | **One event, one line:** when `objective_mastered` and `hard_topic_overcome` share the pillar and the instant, the list shall show only «Superaste». Achievements of the same instant are ordered: topic, hard pillar, pillar, weekly goal. | Must |
| M07b-R04 | **Album:** one sticker per topic with at least one earned pillar. The topic cover (X01) is split into as many pieces as the topic has pillars; the piece of each earned pillar is in color and the rest is dimmed. Under it: the title and «n de m», or «✓ Completo» when all are earned. Tapping it opens the topic page. | Must |
| M07b-R05 | **Earned stays earned** *(proposed, see Open questions 1)*: a pillar that was mastered once shall keep its color in the album and its line in the list, also when its current state changes. The current state is shown in Hoy, Materias and the topic page (M07). | Must |
| M07b-R06 | The album order shall be: complete topics first, then the larger share earned, then more pillars earned, then title. | Must |
| M07b-R07 | The heading shall count earned pillars in words («Ya dominaste 10 pilares»). No score, points, level, rank or percentage appears (M07-R01). | Must |
| M07b-R08 | **List:** newest first, grouped as «Esta semana», «La semana pasada» and then by month, in the family timezone, weeks from Monday. Older pages load only when the student taps «Ver los anteriores»: no infinite scroll (X01-R14). | Must |
| M07b-R09 | **No pressure** (FE-STU-03, X01-R14): no locked or missing achievements, no countdowns, no comparison with other students, no time-based badge other than the weekly goal the guardian sets, and no copy about losing something. | Must |
| M07b-R10 | The `reward` color shall mark only achievements, together with an icon and words. The color is not the only sign of a complete topic. | Must |
| M07b-R11 | If the pillar or the topic no longer exists, the list shall keep the achievement with a general text («Dominaste un pilar», «Completaste un tema») and without a link. | Must |
| M07b-R12 | States: loading (skeleton); empty («Tu álbum empieza con la primera lámina», with «Ver mis materias»); error with «Reintentar»; offline shows the last data with the offline notice. If a later page fails, what is already on screen stays. | Must |
| M07b-R13 | The data shall refresh after an assessment is submitted, after a class ends, and on focus at most once a minute (as M07-R09). | Must |
| M07b-R14 | Accessibility: each sticker is one link that reads «Fracciones: 1 de 4 pilares»; the pieces are hidden from screen readers; targets ≥ 44 pt / 48 dp; no text is cut at the largest font step; read-aloud for primary (FE-X-05). | Must |
| M07b-R15 | The app shall not log or send to Sentry pillar or topic titles; only ids, kinds and counts (M07-R11). | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| M07b-AC01 | Given one achievement of each kind, then each shows the words of M07b-R01, and the weekly goal shows its Monday to Sunday in the family timezone. | unit + component |
| M07b-AC02 | Given `objective_mastered` and `hard_topic_overcome` for one pillar at one instant, then one line «Superaste …» appears, also when they arrive in different pages. | unit |
| M07b-AC03 | Given a topic with 5 pillars and 2 earned, then its sticker has 5 pieces that cover the whole picture, 2 of them in color, and reads «2 de 5». | unit (pieces) + component |
| M07b-AC04 | Given a pillar earned before whose status is now `in_progress`, then its piece is still in color and the topic page says «En progreso». | component |
| M07b-AC05 | Given an achievement earned on Sunday at 23:30 in Costa Rica (Monday in UTC), then it belongs to the week that ends that Sunday. | unit |
| M07b-AC06 | Given two pages, when the student taps «Ver los anteriores», then the second page is added once, without repeated or missing items, and nothing loads by scrolling. | component (mock API) |
| M07b-AC07 | Given an achievement whose pillar was deleted, then its line has the general text and no link. | component |
| M07b-AC08 | Given no achievements, then the empty state appears and «Ver mis materias» opens Materias. | component |
| M07b-AC09 | Given a failed first load, then «Reintentar» loads it; given a failed second page, then the first stays. | component |
| M07b-AC10 | Given a screen reader, then each sticker reads its sentence once. | component (a11y) |
| M07b-AC11 | Given a submitted assessment, when the student opens Logros, then the queries were refetched. | component |

## Out of scope

- Streak and weekly goal ring (M08-R08).
- The celebration at the end of a class (M05-R17) and the push to the guardian (BE-NOT-01).
- The guardian's recent achievements (FE-RPT-01, M11).
- New kinds of achievements, sharing them, or prizes.

## Dependencies (Developer B)

**Contract (reviewed by both developers)**
- [ ] 1. `GET /v1/students/:id/achievements`: newest first, by pages, for the student and the guardians of the family. Requested on JoseDanielRojas/tutoria#42 (B1). Proposed shape in `design.md`.
- [ ] 2. `everMastered: boolean` in `ObjectiveMastery`, for M07b-R05. `masteredAt` cannot be used: it goes back to null when a pillar stops being mastered.

**Weekly goal, found reading #16 while writing this spec**
- [ ] 3. **A goal met two weeks in a row can be lost.** `storeAchievements` skips a `weekly_goal` when another one exists in the previous 7 days, not in the same week. Met on Friday and then on Wednesday of the next week, the second one is not stored. Proposed: compare the week (`weekOf`, family timezone).
- [ ] 4. **A goal met in a class is not recorded.** `detectWeeklyGoal` runs only in `submitAssessment`. If the minutes of a class reach the goal, nothing is stored, and later assessments of that week start above the goal, so they do not store it either. Proposed: check it when a session ends too.

## Decisions

- **Its own spec, M07b.** M08 left badges out and M07 covers current state. Same naming as M05b (Developer A's call).
- **Everything the child earned, nothing they lack** (mockup approved by Developer A, 2026-12).
- **The weekly goal shows its week, not its minutes:** the minutes are not stored with the achievement (Developer A's call).

## Open questions (Jose)

1. **Pedagogy: does the album keep its color?** Proposed: yes (M07b-R05). A child who has a bad day sees the pillar to review in Materias, without losing a sticker. The alternative is that the album follows the current state, which needs no new field but can remove color.
2. **Copy** of M07b-R01 and of the empty state.
