# M01 Accounts, profiles and consent: frontend tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]**. Each task names the requirements it covers and its test.

## Prerequisites
- [x] 0a. **[B]** `packages/contracts` M1 schemas and error codes (see spec *Dependencies*). Merged: JoseDanielRojas/tutoria#8 (`INTEREST_IDS` included).
- [x] 0b. **[B]** Guardian PIN backend: `profiles.pin_hash`, `PUT /v1/me/pin`, `POST /v1/me/pin/verify` with lockout + RLS test. Merged: #7 (spec) and #8.
- [x] 0c. **[B]** Monorepo scaffold, CI and local Supabase (README build-order step 1). Merged: #5.
- [ ] 0d. `apps/app` shell: Expo Router, NativeWind theme from `DESIGN.md` tokens, Barlow Condensed bundled, i18n wiring, Sentry with scrubbing, navigation shell (README build-order step 1, Developer A). Draft: #6.

## Tasks
- [ ] 1. API client for M1 + mocks validated against contract schemas; central error mapping; single-flight student token refresh; logger scrubbing test — covers M01-R18, M01-R20, test: `src/api/mocks/m1.test.ts`, `src/api/client.test.ts`, `src/lib/logger.test.ts` (M01-AC12, M01-AC14).
  Split in two PRs, because the M1 contract schemas were still in #8:
  - 1a. transport: guardian and student tokens, the central error mapping by code, one refresh on `UNAUTHORIZED` and none on `PIN_INCORRECT`, single-flight student refresh, offline, the app logger with its scrubbing test — test: `src/api/client.test.ts`, `src/api/errors.test.ts`, `src/lib/logger.test.ts` (M01-AC12, M01-AC14). No contract schemas: unknown codes and bodies map to `unknown`. Draft: #40;
  - 1b. after #8 merges: the M1 endpoints parsed with the contract schemas, mocks validated against them (`src/api/mocks/m1.test.ts`), and the screens' pending APIs wired to the client. Draft: #52.
- [ ] 2. Auth screens: welcome, sign-up, sign-in (email+password, magic link, Google, Apple) — covers M01-R01, test: component tests (`src/features/auth/*.test.tsx`). The Playwright `auth.spec.ts` moves to task 14, because it needs a running Supabase. Draft: #20.
- [ ] 3. Root route guard deriving mode/step from `GET /v1/me` and the stored device secret; move the shell's student tabs under `student/(tabs)/` so the profile picker opens outside the tab bar — covers M01-R03, M01-R14 (routing part), test: `src/features/guard/resolve-route.test.ts`, `src/features/guard/RouteGuard.test.tsx` (M01-AC02). Tests stay out of `src/app/`, where Expo Router would treat them as routes. `GET /v1/me` is injected through a `MeApi` interface; task 1 provides the real one. Draft: #21.
- [ ] 4. `OnboardingProgress` + family step with local draft — covers M01-R02, test: component. Draft: #22.
- [ ] 5. `ConsentCard` + account consent step calling `POST /v1/onboarding` — covers M01-R04, test: component (M01-AC03). Draft: #23.
- [ ] 6. `StudentForm` with `SchoolSearch`, `ChipMultiSelect` (12 interests, 1 to 3, plus "Otro"), `AvatarGrid` and PIN entry; student consents; create student with the PIN in one request; interest labels in `packages/i18n` — covers M01-R05, M01-R19, test: component (M01-AC13). Split in two PRs to keep them reviewable: the form parts (#24), then the form, the student consents and the request on `onboarding/student` and `guardian/students/new` (#25). The Playwright run moves to task 14, because it needs a running Supabase. The subject chips use the catalog endpoint **[B]** (#80, wired in #82).
- [ ] 7. Done screen — covers M01-R06, test: component. Draft: #27.
- [ ] 8. `SetupChecklist` on guardian home, hide/reopen — covers M01-R07, M01-R08, test: component + Maestro (M01-AC04, M01-AC05). Draft: #28.
- [ ] 9. Student mode setup: guardian PIN creation + device pairing + secure storage — covers M01-R09, M01-R10, test: Maestro `student-mode-setup.yaml` (M01-AC06). Draft: #29.
- [ ] 10. Profile picker + `PinPad` + student session start, `PIN_INCORRECT` / `PIN_LOCKED` / `DEVICE_REVOKED` handling — covers M01-R11, M01-R12, test: component + Maestro (M01-AC07, M01-AC11). Draft: #30. Long lockouts in hours: #85.
- [ ] 11. Exit student mode with guardian PIN, forgot-PIN full sign-in and reset — covers M01-R13, test: Maestro (M01-AC08). Draft: #32.
- [ ] 12. Unlinked and student-blocked full-screen states; `CONSENT_REQUIRED` routing — covers M01-R14, M01-R16, test: component + mock-API e2e (M01-AC09, M01-AC10). Draft: #34.
- [ ] 13. Ajustes: students (edit, change PIN), devices (list, revoke), consents (view, revoke, re-grant), guardian PIN, initial setup — covers M01-R15, test: component + Playwright. Split in four stacked PRs to keep them reviewable:
  - 13a. Ajustes home (with "Agregar estudiante", M01-R19, and "Configuración inicial") and devices (#35);
  - 13b. consents: view, withdraw with the consequence, give again; the `CONSENT_REQUIRED` target (M01-R16) (#36);
  - 13c. students: the list in Ajustes, edit, change the student PIN (#37);
  - 13d. guardian PIN: change with the current PIN, "Olvidé mi PIN" through the full sign-in (#38).

  The Playwright run moves to task 14, because it needs a running Supabase. Open questions for **[B]**: the catalog school name in `Student` (#37), and what withdrawing an account consent blocks (#36).
- [ ] 14. End-to-end pass: two students from sign-up to picker on web (Playwright) and iOS/Android (Maestro), including the Playwright `auth.spec.ts` from task 2; a11y audit of all M01 screens — covers M01-AC01, M01-AC11, M01-R17.
