# M01 Accounts, profiles and consent: frontend

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José), Jose
Scope refs: ALCANCE §2, §3 (M1), §10, §13 (AC "dos estudiantes con perfiles separados") · System spec refs: FE-ONB-01/02, FE-NAV-01/02, FE-SET-01, FE-NOT-01, FE-X-04/05/07/08, BE-AUTH-01..08, DB-10, DB-11, DB-31
Design refs: `DESIGN.md`, `PRODUCT.md`, `apps/CLAUDE.md` (JoseDanielRojas/tutoria#1, #2)

> **Slice:** this feature spec covers the **frontend** of M01 (`apps/app`). The backend behavior is specified in `specs/backend.md` §3 (BE-AUTH-*); new backend needs are listed under *Dependencies* for Developer B.

---

## Problem and goal

A guardian must be able to create the family account, give the legally required consents, register each child with a separate profile, and hand a device to the child so the child can log in safely without an email. Today the onboarding in FE-ONB-01 is an 8-step wizard that asks for everything before the family sees any value, which risks drop-off in the pilot.

**Success:** a guardian goes from download to the child's first class in a few minutes, with only the essential steps, and finishes the rest of the setup later from a checklist; a child enters student mode by picking their avatar and typing a PIN, and cannot leave it without the guardian's PIN.

## Users and scenarios

1. **First run.** Ana (guardian) signs up with Google, names the family, accepts the consents, adds Sofía (4.º grado) with subjects, avatar and PIN, and taps "Empezar la primera clase en este teléfono".
2. **Finish setup later.** On her home screen Ana sees "Completa la configuración" (study availability, school calendar, student mode on another device, notifications) and completes items over the next days.
3. **Second child.** Ana adds Mateo (7.º grado); both appear as separate profiles.
4. **Tablet for the kids.** Ana signs in on the family tablet and turns on student mode there.
5. **Child logs in.** Sofía opens the app on the tablet, taps her avatar, types her PIN and lands on her home.
6. **Wrong PIN.** Mateo mistypes his PIN five times; the app tells him calmly to wait and try later.
7. **Exit student mode.** Ana types her guardian PIN to get back to guardian mode. If she forgot it, she signs in again with her account and sets a new one.
8. **Manage.** In Ajustes, Ana sees the paired devices and revokes an old phone, reviews the consents, changes a child's PIN.

## Requirements

| ID | Requirement (EARS) | Priority |
|---|---|---|
| M01-R01 | The app shall let a guardian sign up and sign in with Supabase Auth using email + password, magic link, Google and Apple (Apple required on iOS when Google is offered). | Must |
| M01-R02 | The onboarding shall have exactly four steps: account → family (name; timezone defaulting to America/Costa_Rica) → account consents → first student. | Must |
| M01-R03 | When the app restarts during onboarding, the app shall resume at the first incomplete step, derived from `GET /v1/me` (no family → family step; family without students → student step). | Must |
| M01-R04 | The consent step shall show each consent as a separate, unchecked control with its document version, a plain-language summary and a link to the full text; the guardian cannot continue until every required consent is granted. Account step: `terms`, `privacy_policy`. Student step: `minor_profile`, `ai_processing`. | Must |
| M01-R05 | The add-student form shall collect: name or nickname, birth date, grade, level (derived from grade, editable), school (search or free text), primary language, subjects, interests (chips), preferences (more examples, more visual, short sessions), avatar from the illustrated set, and a 4-6 digit PIN entered twice. It shall not ask for surname, national ID, address or photo, and the name field shall hint "nombre o apodo". | Must |
| M01-R06 | When the first student is created, the app shall show a done screen offering "Empezar la primera clase en este teléfono" (student mode on this device) and "Ir al inicio". | Must |
| M01-R07 | While setup items are pending, the guardian home shall show a "Completa la configuración" checklist with: study availability, school calendar, student mode on a device, notifications; each item shows its state, opens its flow, and the checklist can be dismissed and reopened from Ajustes. | Must |
| M01-R08 | The app shall request notification permission only from the checklist item or after the student's first completed session, never during onboarding (FE-NOT-01). | Must |
| M01-R09 | When the guardian turns on student mode on a device for the first time in the family, the app shall require the guardian to create a guardian PIN (4-6 digits, entered twice) before pairing. | Must |
| M01-R10 | When student mode is turned on, the app shall pair the device (`POST /v1/devices`), store the device secret only through the secure-store adapter, and lock guardian mode on that device behind the guardian PIN. | Must |
| M01-R11 | While a device is in student mode, the app shall open on a profile picker showing each student of the family by avatar and name, then a PIN pad for the chosen student. | Must |
| M01-R12 | The PIN pad shall use large keys (≥ 56 pt), masked digits, a read-aloud instruction at primary level, and calm feedback on a wrong PIN; lockouts are shown from the API error with the remaining wait time; the app keeps no attempt counter of its own. | Must |
| M01-R13 | When the guardian chooses to exit student mode, the app shall ask for the guardian PIN; after 5 wrong attempts, or on "Olvidé mi PIN", the app shall require a full guardian sign-in and then let the guardian set a new PIN. | Must |
| M01-R14 | If the device was revoked or its refresh fails as revoked, the app shall clear the device secret and show "Este dispositivo ya no está vinculado" with a way to sign in as guardian. | Must |
| M01-R15 | Ajustes shall let the guardian: list devices (name, platform, paired date, last seen) and revoke one with confirmation; view current consents and revoke or re-grant each with a plain explanation of the consequence; edit a student and change the student PIN; change the guardian PIN. | Must |
| M01-R16 | When any API call returns `CONSENT_REQUIRED`, the guardian shall be taken to the missing consent; a student shall see a friendly "Pídele a tu encargado que revise TutorIA" screen instead. | Must |
| M01-R17 | Every M01 screen shall have loading, empty, error and offline states, all text from `packages/i18n`, "usted" for guardians and "tú" for students, accessibility labels on every control and tap targets ≥ 44 pt / 48 dp. | Must |
| M01-R18 | The app shall never log or send to Sentry/analytics names, emails, birth dates, PINs or consent text; only ids and event names. | Must |
| M01-R19 | Where the guardian adds more students, the same add-student flow (with its per-student consents) shall be reachable from home and Ajustes. | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| M01-AC01 | Given a new guardian, when they sign up, create the family, accept the consents and add two students, then both students appear as separate profiles in the guardian home and in the student-mode picker (scope §13). | e2e (Playwright web, Maestro mobile) |
| M01-AC02 | Given a guardian who closed the app after creating the family, when they reopen it, then onboarding resumes at the student step. | e2e |
| M01-AC03 | Given the consent step, then every consent is unchecked by default, shows its version and summary, and "Continuar" stays disabled until all required consents are checked. | component |
| M01-AC04 | Given onboarding is complete, then the guardian home shows the checklist with the four items and their states, and completing an item updates its state without reload. | component + e2e |
| M01-AC05 | Given a new install, when the guardian completes onboarding, then the OS notification permission has not been requested. | e2e (Maestro) |
| M01-AC06 | Given the done screen, when the guardian taps "Empezar la primera clase en este teléfono" for the first time, then they are asked to create a guardian PIN, the device is paired, and the student picker appears. | e2e |
| M01-AC07 | Given a device in student mode, when a student taps their avatar and enters the correct PIN, then they land on their home; with a wrong PIN they see a calm retry message; after the API returns a lockout they see the wait time. | component + e2e (mock API) |
| M01-AC08 | Given a device in student mode, when the guardian enters the correct guardian PIN, then guardian mode opens; after 5 wrong attempts a full sign-in is required, and after it the guardian can set a new PIN. | e2e |
| M01-AC09 | Given a paired device, when the guardian revokes it from another device, then on its next refresh the revoked device shows "Este dispositivo ya no está vinculado" and no student data. | e2e (mock API) |
| M01-AC10 | Given a student whose `ai_processing` consent was revoked, when the student opens a lesson, then the student sees the friendly blocked screen and the guardian is routed to that consent. | component + e2e (mock API) |
| M01-AC11 | Given a screen reader, then every M01 control has a label, the PIN pad announces digits entered without reading the digits aloud, and all targets meet 44 pt / 48 dp. | component (a11y) + manual |
| M01-AC12 | Given any M01 flow, then no request to Sentry/analytics contains a student name, email, birth date or PIN (asserted with a scrubbing test on the logger). | unit |

## Out of scope

- Inviting a second guardian to the family (schema supports it; flow after the MVP).
- Older students with their own login (email).
- Backend implementation of BE-AUTH-* (Developer B).
- School calendar import (M02), study availability editor (M08), data export/deletion (privacy, separate feature): the checklist only links to them.
- Admin panel accounts (M12).

## Dependencies (Developer B)

- `packages/contracts` schemas for M1: onboarding, me, students, student PIN, devices, student-sessions, consents, legal versions, errors (JoseDanielRojas/tutoria#3, point 2.6).
- **New: guardian PIN.** `profiles.pin_hash` (argon2id), `PUT /v1/me/pin` (set/change, requires recent auth for change after a forgot flow), `POST /v1/me/pin/verify` with lockout after 5 attempts per profile+device, returning a typed error with the wait time. (Replaces the open point 2.3 in #3 with decision (b).)
- `GET /v1/devices` must return `name`, `platform`, `createdAt`, `lastSeenAt`.
- Avatar ids: `students.avatar` stores an id from the illustrated set; the API validates it against a list in contracts.

## Open questions

- Minimum age to use the app without an adult present (Phase 0): may change whether student mode needs extra guardrails for grades 1-2.
- Should the guardian PIN be verifiable offline (hashed on device) so a guardian can exit student mode without connection? Proposal: online-only in Phase 1, with the full sign-in fallback.
- Which students appear on a paired device: all of the family (proposal for Phase 1) or a per-device selection.
- Size of the avatar set (proposal: 12 illustrated characters, same illustrator as the covers).
