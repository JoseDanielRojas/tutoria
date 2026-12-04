# X01 Frankie brand: tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]** (Developer B) or **[D]** (design deliverable). Each task names the requirements it covers and its test.

## Prerequisites
- [ ] 0a. This spec, the ADR and `docs/brand/` approved: Jose approves, Developer B reviews the dependencies.
- [ ] 0b. `apps/app` shell (#6) and the M01 screens (#20-#25) merged or stacked. They take the new look through tokens; no rebase is needed.
- [ ] 0c. **[D]** Interim decisions confirmed (spec *Open questions* 1-3).

## Tasks
- [ ] 1. **Theme v2:**
  - semantic color roles and `contrast.test.ts`;
  - `levels.js` and `LevelThemeProvider`;
  - `motion.js`;
  - Plus Jakarta Sans bundled;
  - migrate the existing primitives (`Button`, `TextField`, `Checkbox`, `ChoiceList`, `PillRadioGroup`, `ChipMultiSelect`, `AvatarGrid`, nav) to the semantic roles.

  Covers X01-R02, X01-R03, X01-R04, X01-R05. Test: `src/theme/contrast.test.ts` (X01-AC01), `LevelThemeProvider.test.tsx` (X01-AC10), plus the existing component tests unchanged.
- [ ] 2. **`BrandLockup` and `BrandIsotype`** (react-native-svg, flat brand colors, monochrome); they replace `Wordmark` in the rail, auth and onboarding. Covers X01-R01. Test: component (X01-AC02).
- [ ] 3. **`Skeleton`, `EmptyState`, `ErrorState`** and **`ContentRail`** (finite, keyboard and buttons). Covers X01-R07, X01-R14, X01-R16. Test: component (X01-AC04).
- [ ] 4. **Catalog pieces:**
  - `AdventureCover` (cover key, fallback, lift with Reduce Motion), `HeroMission`, `SubjectTile`, `MasteryIndicator`, `ContinueLearningCard`, `UpcomingExamCard`;
  - a development-only gallery route with labeled fixtures;
  - placeholder art folders.

  Covers X01-R06, X01-R13, X01-R15. Test: component (X01-AC05, X01-AC06).
- [ ] 5. **Student home «Hoy» (FE-STU-01):** greeting, hero with the reason line, Continuar, four rails. It uses the planner, progress, calendar and topics through `*Api` interfaces (mocks until M01 task 1 and #18 merge; the B4 endpoint for Continuar). Covers X01-R08. Test: component (X01-AC03) and Playwright at 3 widths (X01-AC11).
- [ ] 6. **`TutorAvatar`** (8 states, placeholder art, Reduce Motion still poses) and **`TutorStylePicker`**:
  - on the first student-mode entry (after the M01 task 10 PIN) and in the student profile;
  - in the guardian's Ajustes > student;
  - persisted through a `StudentsApi.setTutorStyle()` interface; local until B1.

  Covers X01-R10, X01-R11 (avatar part). Test: component (X01-AC07).
- [ ] 7. **Materias and mission detail (FE-STU-02).** Covers X01-R09. Test: component plus Playwright at 3 widths.
- [ ] 8. **`GuardianProgressCard` and the Reportes restyle (FE-RPT-01).** Covers X01-R12. Test: component (X01-AC09).
- [ ] 9. **Finish:**
  - Impeccable finish review of the built theme and screens (phone, tablet, desktop; iOS, Android, web);
  - rewrite `DESIGN.md` and `.impeccable/design.json` from the built world and remove the superseded banner;
  - update `PRODUCT.md` if anything changed.

  Covers all. Test: X01-AC11, a11y audit.

The session placement of `TutorAvatar` (X01-R11, X01-AC08) ships with the M05 tutoring session screen, not as a separate task here.

## Backend [B] (see design *Dependencies*)
- [ ] B1. `students.tutor_style`: migration, contract field, update endpoint, RLS test case.
- [ ] B2. Tutor prompt style block and eval cases for both styles, with a `pnpm evals` run. **Ask before running: it costs money.**
- [ ] B3. (optional) `StudyTask.reasonCode` from the planner.
- [ ] B4. Student endpoint for the last open session.
- [ ] B5. (later) `Topic.coverKey` on the server.
- [ ] B6. `GET /v1/subjects` (already requested in M01).

## Design deliverables [D]
- [ ] D1. Final logotype and isotype (SVG).
- [ ] D2. Frankie Amigable and Frankie Dinámico, 8 states each.
- [ ] D3. The cover library, pilot subjects first, plus hero crops.
- [ ] D4. App icon and splash.
