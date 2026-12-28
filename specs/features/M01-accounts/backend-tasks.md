# M01 Accounts, profiles and consent: backend tasks

Developer B slice of M01. Frontend spec, design and tasks: `spec.md`, `design.md`, `tasks.md` in this folder (Developer A). Backend behavior: `specs/backend.md` §3 (BE-AUTH-01..14), `specs/database.md` DB-10, DB-11, DB-13. One task per PR, in order.

- [x] B0. Monorepo scaffold, CI, local Supabase on Postgres 17 (FE task 0c) — BE-X-03/04/06/10, DB-05. PR #5.
- [x] B1. Contracts for M1: `MeResponse`, `OnboardingRequest`, `CreateStudentRequest`, `StudentPinRequest`, `GuardianPinRequest`, `GuardianPinVerify`, `PairDeviceRequest/Response`, `DeviceList`, `StudentSessionRequest/Response`, `ConsentList`, `ConsentRequest`, `LegalVersions`, `AVATAR_IDS`; error codes `PIN_LOCKED`, `DEVICE_REVOKED`, `RECENT_AUTH_REQUIRED` (FE task 0a) — test: schema tests.
- [x] B2. Migration `guardian_pin_and_lockouts`: `profiles.pin_hash`, `pin_attempts` with RLS forced + case in `rls_isolation.sql`; regenerate types — DB-13, test: `pnpm db:test`.
- [x] B3. Auth middleware: Supabase JWT (JWKS) and student EdDSA tokens → claims → `withUserContext` — BE-X-02/03, test: unit + integration.
- [x] B4. `POST /v1/onboarding`, `GET /v1/me` (incl. no-profile and `setup`) — BE-AUTH-01, 07, 11, test: integration.
- [x] B5. Students: `GET/POST/PATCH /v1/students`, `PUT /v1/students/:id/pin` with consents — BE-AUTH-02, 03, test: integration.
- [x] B6. Consents and legal versions — BE-AUTH-08, BE-X-05, test: integration.
- [x] B7. Guardian PIN: `PUT /v1/me/pin`, `POST /v1/me/pin/verify` with lockout (FE task 0b) — BE-AUTH-09, 10, 12, test: integration.
- [x] B8. Devices and student sessions: pair, list, revoke, PIN login with lockout, refresh rotation, `DEVICE_REVOKED` — BE-AUTH-04, 05, 06, test: integration.
- [x] B9. Review follow-ups (PR #8): `PIN_INCORRECT` (422, `attemptsRemaining`) for wrong PINs, unknown device / wrong secret → `DEVICE_REVOKED`, optional `pin` in `POST /v1/students`, `RateLimitedDetails`, `PinIncorrectDetails`, `Locale` enum — BE-X-04, BE-AUTH-02, 05, 07, 09, 10, test: schema + integration.
- [x] B10. School: `GET /v1/schools?q=` and free-text `schoolName` (`students.school_name`) — BE-AUTH-13, BE-AUTH-02, DB-17, test: schema + integration.
- [x] B11. Review follow-ups (PR #8 approval notes): rate limits and `Idempotency-Key` entries in Postgres, shared by every API machine and kept across restarts; escalating PIN lockouts (15 min, 1 h, 24 h); `X-Forwarded-For` only with `TRUST_X_FORWARDED_FOR` — BE-X-07, BE-X-08, BE-AUTH-05, BE-AUTH-10, DB-13, DB-23, test: unit + integration + `pnpm db:test`.
- [x] B12. Subject catalog: `GET /v1/subjects` for the add-student subject picker (E2E run 2026-12-19: a new student had no subjects, so the material review could not be confirmed) — BE-AUTH-14, test: schema + integration.
- [x] B13. CORS for the web app: allowlist from `CORS_ALLOWED_ORIGINS` (E2E run 2026-12-19: the Expo web app could not call the API without a proxy) — BE-X-11, test: unit.

Open (needs a decision before B8 ships on web): device secret storage on web (httpOnly cookie for `/v1/student-sessions/refresh`?), see `design.md` Risks.
