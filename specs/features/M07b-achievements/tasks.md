# M07b Achievements: frontend tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]**. Not started until `spec.md` is approved.

## Prerequisites
- [ ] 0a. **[B]** `GET /v1/students/:id/achievements` (spec *Dependencies* 1). Until merged, tasks use mocks validated by the proposed schema.
- [ ] 0b. **[B]** `everMastered` in `ObjectiveMastery` (spec *Dependencies* 2), if Jose accepts M07b-R05.
- [ ] 0c. **[B]** Weekly goal: same week instead of 7 days, and detection when a class ends (spec *Dependencies* 3 and 4). Not blocking for the app.
- [ ] 0d. M07 task 1 (progress API calls) and the X01 topic covers.

## Tasks
- [ ] 1. API calls, mocks and the pure functions (`mergeAchievements`, `achievementText`, `groupByWeek`, `albumTopics`, `stickerPieces`) — covers M07b-R01, R03, R05, R06, R08, R11, test: `src/features/achievements/*.test.ts` (M07b-AC01, AC02, AC03, AC05).
- [ ] 2. `TopicSticker` and the album — covers M07b-R04, R05, R10, R14, test: component (M07b-AC03, AC04, AC10).
- [ ] 3. Logros screen: heading, newest, list and «Ver los anteriores» — covers M07b-R02, R07, R08, R09, R11, test: component (M07b-AC01, AC06, AC07).
- [ ] 4. States, refresh and logging pass — covers M07b-R12, R13, R15, test: component (M07b-AC08, AC09, AC11) + logger scrubbing.
