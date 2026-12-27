# M10 Guardian settings: frontend tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]**. Each task names the requirements it covers and its test.

## Prerequisites
- [ ] 0a. **[B]** Families, notification preferences and privacy endpoints. In review: JoseDanielRojas/tutoria#18. Until merged, tasks use mocks validated by the #18 schemas.
- [ ] 0b. **[B]** Daily maximum per child, safety lock, re-auth on delete/close, usage endpoint and `budget_warning` (see spec *Dependencies*).
- [ ] 0c. M01 settings screens (devices, consents, students) and the auth adapter.

## Tasks
- [ ] 1. Settings API calls, mocks (`src/api/mocks/m10.ts`) and the pure functions (`quietHoursLabel`, `prefsView`, `exportRowState`, `canConfirmDelete`, `usageView`) — covers M10-R03..R05, R08, R09, test: `src/features/settings/*.test.ts`.
- [ ] 2. Ajustes hub, Familia and Horas de silencio — covers M10-R01..R03, test: component (M10-AC01).
- [ ] 3. Notificaciones (guardian and per child, daily maximum) — covers M10-R04..R06, test: component (M10-AC02, M10-AC03).
- [ ] 4. Uso de Frankie — covers M10-R07, test: component (M10-AC04).
- [ ] 5. Privacidad: export rows and download — covers M10-R08, test: component (M10-AC05).
- [ ] 6. Delete a child and close the family (`DangerScreen`, re-auth, local cleanup) — covers M10-R09, R10, test: component (M10-AC06, M10-AC07).
- [ ] 7. States and logging pass — covers M10-R11, R12, test: component + logger scrubbing (M10-AC08).
