# M07b Achievements: frontend design

Companion to `spec.md`. Server facts checked on JoseDanielRojas/tutoria#81 (`efbf3ed`), which includes #16.

## Approaches considered

**What the album shows**
- **A. What was earned (proposed).** Never loses color. Needs `everMastered`.
- B. Current mastery. No contract change, but a bad practice removes color, which FE-STU-03 («no punishments») advises against.
- C. Derive it from `mastery-history`. No contract change, but the endpoint returns the oldest 500 events of the student, so recent ones can be missing.

**Older achievements**
- **«Ver los anteriores» (chosen).** The student decides.
- Infinite scroll: ruled out by X01-R14.

## API

| Need | Call | Query key |
|---|---|---|
| List and newest | `GET /v1/students/:id/achievements?limit&cursor` (new) | `['achievements', studentId]` (infinite query) |
| Album | `GET /v1/students/:id/mastery` (#16) + `everMastered` (new) | `['mastery', studentId]` (shared with M07) |

Proposed contract, in `packages/contracts/src/progress` (both developers review it):

```ts
export const Achievement = z.object({
  id: Id,
  kind: z.enum(['objective_mastered', 'topic_mastered', 'hard_topic_overcome', 'weekly_goal']),
  earnedAt: IsoDateTime,
  /** Null for weekly_goal, or when the topic or pillar no longer exists. */
  subjectId: Id.nullable(),
  topicId: Id.nullable(),
  topicTitle: z.string().nullable(),
  objectiveId: Id.nullable(),
  objectiveTitle: z.string().nullable(),
});
export const AchievementList = z.object({
  studentId: Id,
  achievements: z.array(Achievement),
  nextCursor: z.string().nullable(),
});
```

- **Cursor on `(earned_at, id)`, not a date.** One assessment stores several achievements with the same `earned_at`, so paging with `before` could skip some.
- For the pillar kinds the table stores `objective_id` and leaves `topic_id` null: the server resolves the topic through the pillar.
- Neither id has a foreign key, so a row can outlive its pillar: hence the nullable titles (M07b-R11).

## Data

`achievements` exists, with RLS. No migration is needed for the list. `everMastered` = an `objective_mastered` row exists for that pillar; an index on `(student_id, earned_at desc, id)` is Developer B's call.

## Engine / AI

None. The two weekly goal points of *Dependencies* are in the API, not in the engine.

## UI

| Surface | File | Content |
|---|---|---|
| Logros | `student/(tabs)/achievements.tsx` (exists, placeholder) | heading, newest, album, list |

Phone: one column, album of 3 per row. Tablet: more stickers per row. Desktop: album on the left, list on the right.

**Pure functions** (`src/features/achievements/`), each with unit tests:
- `mergeAchievements(items)`: M07b-R03 over all loaded pages.
- `achievementText(item, timezone)`: i18n key and parameters, with the general text of M07b-R11.
- `groupByWeek(items, now, timezone)`: M07b-R08.
- `albumTopics(objectives)`: groups by topic, counts and orders (M07b-R04, R06).
- `stickerPieces(count)`: rectangles in 0..1. Up to 3 pillars: rows. From 4: two columns; when the number is odd, the last piece takes the whole row.

**Components:** `NewestAchievement`, `TopicSticker`, `AchievementRow`, `AchievementGroup`.

`TopicSticker` draws the dimmed cover once and, on top, one clipped copy per earned piece (`overflow: 'hidden'` with an offset). It needs no new dependency and no SVG mask. Dimming uses opacity, because grayscale filters are not available on every platform we support.

## Copy samples (es-CR, «tú», drafts for Jose)

- «Mis logros» · «Ya dominaste 10 pilares.» · «Lo más nuevo» · «Ver el tema»
- «Mi álbum» · «Cada lámina se llena de color con lo que dominas.» · «Completo» · «1 de 4»
- «Lo que has logrado» · «Ver los anteriores»
- Empty: «Tu álbum empieza con la primera lámina» · «Cuando domines algo de un tema, su lámina aparece aquí y se va llenando de color.» · «Ver mis materias»

## Risks

- **No endpoint yet:** built with mocks validated against the proposed schema; it is not merged before both developers accept the contract.
- **Weekly goal gaps:** until they are fixed, some weeks met will be missing from the list. The app does not try to fill them in.
- **Pillars added later:** a complete topic can go back to «3 de 4» when new material adds a pillar. Its «Completaste …» line stays.
- **Many images on a long album:** covers are shared vector art, and only topics with something earned are drawn.
