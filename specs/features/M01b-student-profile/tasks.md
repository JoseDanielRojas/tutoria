# M01b Student's own profile: frontend tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]**. Not started until `spec.md` is approved.

## Prerequisites
- [ ] 0a. **[B]** `PATCH /v1/me/student` and the fields `tutorStyle` and `readAloud` (spec *Dependencies* 1 and 2). Until merged, tasks use mocks validated by the proposed schema.
- [ ] 0b. JoseDanielRojas/tutoria#76 and its profile picker. Blocks only task 5.
- [ ] 0c. `TutorStylePicker` (X01 task 6). Blocks only task 3.
- [ ] 0d. Jose approves the text of M01b-R09. Blocks only task 4.

## Tasks
- [ ] 1. API call, mocks and the pure functions (`toggleInterest`, `readAloudFor`, `changeQueue`) — covers M01b-R04, R07, R08, R14, test: `src/features/student-profile/*.test.ts` (M01b-AC02, AC06, AC08) + logger scrubbing.
- [ ] 2. Mi perfil from the animal in Hoy, animal and interests — covers M01b-R01, R02, R03, R04, R05, R08, R13, test: component (M01b-AC01, AC02, AC03, AC04, AC07, AC12).
- [ ] 3. Frankie and read-aloud, shared with the class, and the move from the device — covers M01b-R06, R07, test: component (M01b-AC05, AC06).
- [ ] 4. «Lo que Frankie sabe de ti» — covers M01b-R09, test: component (M01b-AC11).
- [ ] 5. Change profile — covers M01b-R10, test: component (M01b-AC09, AC10).
- [ ] 6. Offline, refresh on focus and accessibility pass — covers M01b-R11, R12, R13, test: component (M01b-AC11, AC12).
