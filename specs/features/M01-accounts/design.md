# M01 Accounts, profiles and consent: frontend design

Companion to `spec.md`. Visual language: `DESIGN.md` ("Catalog Wall"). Rules: `apps/CLAUDE.md`.

## Approaches considered (onboarding)

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | Full 8-step wizard (FE-ONB-01 as written) | Everything set at the end, but long and asks for device/availability before any value | Rejected |
| B | **Short onboarding (4 steps) + "Completa la configuración" checklist** | Fastest path to the first class; push permission after value; needs a checklist component and changes FE-ONB-01 | **Chosen** (Developer A) |
| C | Wizard with skippable optional steps | Middle ground, but still 8 screens in a row | Rejected |

Other decisions (Developer A): frontend-only slice; exit student mode with a **guardian PIN**; one guardian per family in the MVP; **illustrated avatar set**, never photos.

## Routes (Expo Router)

Routes live in `src/app/` (Expo SDK 58). `guardian/` and `student/` are real URL segments, as in the app shell (JoseDanielRojas/tutoria#6).

```
src/app/
  (auth)/
    welcome.tsx              value + "Crear cuenta" / "Ya tengo cuenta"
    sign-in.tsx              email+password, magic link, Google, Apple
    sign-up.tsx
    onboarding/
      family.tsx             step 2
      consents.tsx           step 3 (account consents) -> POST /v1/onboarding
      student.tsx            step 4 (form + student consents + PIN) -> POST /v1/students
      done.tsx               "Empezar la primera clase en este teléfono" | "Ir al inicio"
  guardian/
    (tabs)/index.tsx         home + SetupChecklist (other tabs from the shell)
    students/new.tsx         same StudentForm as onboarding step 4
    settings/
      index.tsx
      students/[id].tsx      edit + change student PIN
      devices.tsx            list + revoke
      consents.tsx           view, revoke, re-grant
      guardian-pin.tsx       change guardian PIN
  student/
    setup-guardian-pin.tsx   first time only (M01-R09)
    pick-profile.tsx         avatar grid
    pin.tsx                  PIN pad for chosen student
    exit.tsx                 guardian PIN to leave student mode
    reauth.tsx               full guardian sign-in: forgotten or locked guardian PIN (M01-R13)
    unlinked.tsx             M01-R14
    blocked.tsx              CONSENT_REQUIRED for students (M01-R16)
    (tabs)/                  student home and tabs from the shell (moved under (tabs)/ in task 3)
```

Route guard (root layout): resolves the mode from local state + `GET /v1/me`:
1. Device has a stored device secret → `student/pick-profile` (guardian routes require `student/exit` first).
2. Guardian session without family → `onboarding/family`; family without students → `onboarding/student`.
3. Otherwise `guardian/` home.

## Screens

### Onboarding (4 steps)
- One step per screen, a 4-segment progress track (white for current, mint with a check for done), "Atrás" and "Continuar" (primary button, full width on phone).
- **Family:** name ("Familia Rojas"), timezone preselected (America/Costa_Rica, changeable). The draft is kept in local storage (non-sensitive) until the consents call succeeds.
- **Consents (account):** two separate cards (`terms`, `privacy_policy`). Each card has a title, version chip ("v1.0"), 2-3 line plain summary, "Leer completo" link (opens in-app browser) and an unchecked checkbox. "Continuar" is disabled until both are checked. On continue: `POST /v1/onboarding {familyName, timezone, consents[]}` (BE-AUTH-01).
- **First student:** `StudentForm` (below) followed by its own consent cards (`minor_profile`, `ai_processing`) with the student's name in the text ("Autorizo a Frankie TutorIA a crear el perfil de Sofía…"). On submit: one `POST /v1/students` with the consents and the PIN (the API stores both in one transaction).
- **Done:** the student's avatar large, "Sofía está lista para su primera clase", two actions.

### StudentForm (shared by onboarding, add student, edit)
Sections on one scrolling screen with sticky "Guardar":
1. *Quién es:* name or nickname (hint "Solo nombre o apodo"), birth date (native date picker), grade (1.º-12.º), level chip auto-set from grade (1.º-6.º primaria, 7.º+ secundaria; avanzado chosen by the guardian), school, primary language.
   - **School** (`SchoolSearch`): a search field that queries `GET /v1/schools?q=` from 2 characters (debounced 300 ms, up to 20 results, accents ignored by the API). The last row is always "No está en la lista", which turns the field into free text (`schoolName`, 1-120 characters). Picking a school sends `schoolId` and clears `schoolName`; typing a name does the opposite.
2. *Qué estudia:* subjects as chips (multi-select), from a global subject catalog. The section is hidden while the catalog is unavailable; `subjectIds` is optional.
3. *Lo que le gusta:* 12 interest chips from `INTEREST_IDS`, each with its 16px line icon: Fútbol, Animales, El espacio, Dinosaurios, Música, Dibujo y arte, Videojuegos, Cocina, Naturaleza, Robots y tecnología, Baile, Superhéroes. The guardian picks 1 to 3; at 3 the other chips are disabled with the hint "Elija hasta 3". An "Otro" text field (optional, 40 characters) is used only for the tutor's examples, never for covers. Copy: "Usamos sus gustos para las portadas y los ejemplos de las clases."
4. *Cómo aprende mejor:* three toggles (más ejemplos, más visual, sesiones cortas).
5. *Su avatar:* grid of the illustrated set (3 columns phone, 6 tablet), selected tile lifted with a mint ring and a check (Lift-Not-Line).
6. *Su PIN:* two masked numeric fields ("PIN", "Repita el PIN"; digits only, 4-6) with a match check, shown after the first save attempt; "Lo usará para entrar en modo estudiante". The large `PinPad` is for students entering student mode (task 10), not for the guardian's form.

### Setup checklist (guardian home)
- A panel above the rows: title "Completa la configuración", "2 de 4 listo", four rows with icon, label, state (check badge or "Pendiente") and chevron.
- Items and their completion signal: availability (`GET /v1/students/:id` has availability), calendar (any calendar connection or event; links to M02, shows "Pronto" if M02 is not shipped), student mode (any active device), notifications (push token registered for the guardian).
- "Ocultar" stores a local flag; Ajustes > "Configuración inicial" reopens it.

### Student mode
- **Setup guardian PIN** (first time in the family): explains why ("Para que solo usted pueda salir del modo estudiante"), PIN twice, then `POST /v1/devices` with a device name prefilled ("iPhone de Ana", editable) and platform.
- **Pick profile:** full-screen navy, "¿Quién va a estudiar?", avatars as large tiles (2 columns phone, 4 tablet) with the name below in the display face; a small lock "Modo encargado" in a corner opens `exit.tsx`. Primary level reads the title aloud on open (toggle in Ajustes).
- **PIN pad:** the chosen avatar on top, 4-6 dots, 3×4 keypad (keys ≥ 56 pt, display face digits), delete key and an "Entrar" key enabled from 4 digits (no auto-submit, so the API never has to reveal PIN length). `PIN_INCORRECT`: dots shake once (none under Reduce Motion) + "Ese no es tu PIN. Intenta otra vez." The student never sees an attempt count. `PIN_LOCKED`: the wait from `details.retryAfterSeconds`, rounded up: under 1 hour "Espera {n} minutos y vuelve a intentar."; from 1 hour "Espera {n} horas o pídele a tu encargado que te ponga un PIN nuevo." (a new PIN clears the lockout, BE-AUTH-03). `DEVICE_REVOKED`: go to `unlinked`.
- **Exit:** same keypad, "PIN de encargado", "Olvidé mi PIN" link. `PIN_INCORRECT` shows "PIN incorrecto. Le quedan {n} intentos." from `details.attemptsRemaining`. On `PIN_LOCKED` (5th wrong attempt) or "Olvidé mi PIN": full sign-in (`signInWithOAuth`/password), then `guardian-pin.tsx` in reset mode within 5 minutes (no current PIN needed; after that the API answers `RECENT_AUTH_REQUIRED` and the app asks for sign-in again).
- **Unlinked / blocked:** calm full-screen states with one action.

### Ajustes
Grouped lists (iOS inset grouped / Material list) for: Estudiantes, Dispositivos, Consentimientos, PIN del encargado, Configuración inicial. Destructive actions (revoke device, revoke consent) use the platform confirmation (iOS action sheet / Material dialog) and state the consequence ("Sofía no podrá tener clases hasta que lo vuelva a autorizar").

## Platform adaptation (adaptive)
- Navigation: native stack with large titles on iOS top-level screens; Material top app bar on Android; system Back and edge-swipe preserved (except the student-mode root, where Back does nothing and the lock is the only exit).
- Pickers: native date picker; consent checkboxes are Switch on iOS / Checkbox on Android only if accessibility labels stay identical (else Checkbox everywhere).
- Sign in with Apple shown first on iOS.
- Secure storage: `expo-secure-store` on native; on web, the device secret lives in memory + an httpOnly-cookie strategy to be decided before M1 ships (`apps/CLAUDE.md` §15).

## Data flow and API (contracts from JoseDanielRojas/tutoria#8)

| Screen | Calls | Contract schemas |
|---|---|---|
| Root guard | `GET /v1/me` | `MeResponse` |
| Consents (account) | `GET /v1/legal/versions`, `POST /v1/onboarding` | `LegalVersions`, `OnboardingRequest` |
| Student step / new | `GET /v1/schools?q=`, `POST /v1/students` (with `pin`) | `SchoolSearchQuery`, `SchoolSearchResponse`, `CreateStudentRequest` |
| Edit student | `PATCH /v1/students/:id`, `PUT /v1/students/:id/pin` | `UpdateStudentRequest`, `StudentPinRequest` |
| Setup guardian PIN | `PUT /v1/me/pin`, `POST /v1/devices` | `GuardianPinRequest`, `PairDeviceRequest`, `PairDeviceResponse` |
| Pick profile / PIN | `POST /v1/student-sessions`, `POST /v1/student-sessions/refresh` | `StudentSessionRequest`, `StudentRefreshRequest`, `StudentSessionResponse` |
| Exit | `POST /v1/me/pin/verify` (header `X-Device-Id`) | `GuardianPinVerify`, `GuardianPinVerifyResponse` |
| Devices | `GET /v1/devices`, `DELETE /v1/devices/:id` | `DeviceList` |
| Consents | `GET /v1/consents`, `POST /v1/consents` | `ConsentList`, `ConsentRequest`, `ConsentState` |

Error mapping (codes from `packages/contracts/src/errors.ts`), in one place in the API client (M01-R20):

| Code | HTTP | App behavior |
|---|---|---|
| `UNAUTHORIZED` | 401 | Session problem only: refresh once, then sign-in (guardian) or the profile picker (student). |
| `DEVICE_REVOKED` | 401 | Clear the device secret, go to `unlinked` (M01-R14). |
| `PIN_INCORRECT` | 422 | Stay on the PIN pad, calm retry. Never refresh or sign out. Guardian pad shows `attemptsRemaining`. |
| `PIN_LOCKED` | 429 | Wait message from `retryAfterSeconds`: minutes under 1 hour, hours from there. In Ajustes > PIN del encargado it also points to "Olvidé mi PIN". On the guardian exit pad, go to full sign-in. |
| `RECENT_AUTH_REQUIRED` | 403 | Ask for sign-in again, then return to `guardian-pin.tsx`. |
| `CONFLICT` | 409 | `guardian_pin_missing` → `setup-guardian-pin`; `student_pin_missing` → "Pídele a tu encargado que te ponga un PIN". |
| `CONSENT_REQUIRED` | 403 | Guardian: the consent route. Student: `blocked` (M01-R16). |
| `RATE_LIMITED` | 429 | Wait message from `retryAfterSeconds`. |
| `VALIDATION` | 400 | Inline field errors. |
| network | — | Offline state with retry. |

Student token refresh is single-flight: one in-flight `POST /v1/student-sessions/refresh` shared by every request that got a 401, and the new refresh token is stored before any retry, because a reused token revokes the student's session (BE-AUTH-06).

Query keys: `['me']`, `['students']`, `['student', id]`, `['schools', q]`, `['devices']`, `['consents']`, `['legal-versions']`. Mutations invalidate `['me']` and the affected list. Saving a student also invalidates `['subjects', id]`, which the material review reads (M03-R09).

## Components (new)
`OnboardingProgress`, `ConsentCard`, `StudentForm`, `SchoolSearch`, `ChipMultiSelect`, `AvatarGrid`, `PinPad`, `SetupChecklist`, `ModeLock`, `FullScreenState`. Each in `src/components/` with a Storybook story at phone/tablet/desktop and tests per the spec's ACs.

## Copy samples (es-CR, via i18n)
- Consent summary (`ai_processing`): "Frankie TutorIA usa inteligencia artificial para preparar las clases de Sofía con las fotos de su material. No usamos sus datos para entrenar modelos."
- PIN wrong (student): "Ese no es tu PIN. Intenta otra vez."
- Exit (guardian): "Ingrese su PIN de encargado para salir del modo estudiante."
- Unlinked: "Este dispositivo ya no está vinculado a la familia."

## Risks
- The profile picker has no endpoint to list the students of an already paired device (spec *Dependencies*) → the app calls it through `StudentDeviceApi.listStudents()` and shows an error with retry until **[B]** adds it.
- No endpoint lists the global subjects before a student exists (only `GET /v1/students/:id/subjects`) → the form reads them through a `StudentsApi.listSubjects()` interface and hides the section until the catalog endpoint merges (`GET /v1/subjects`, BE-AUTH-14: #80, used by the app in #82).
- Avatar and interest illustrations depend on the illustrator; ship with 12 avatar placeholders and placeholder covers from the cover world.
- Web token storage strategy is undecided and blocks student mode on web. Until it is decided, the web build keeps tokens in `sessionStorage`, cleared when the tab closes.
- Storybook is not set up in the repo, so the components above have tests but no stories yet.
