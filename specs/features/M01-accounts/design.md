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

```
app/
  (auth)/
    welcome.tsx              value + "Crear cuenta" / "Ya tengo cuenta"
    sign-in.tsx              email+password, magic link, Google, Apple
    sign-up.tsx
    onboarding/
      family.tsx             step 2
      consents.tsx           step 3 (account consents) -> POST /v1/onboarding
      student.tsx            step 4 (form + student consents) -> POST /v1/students, PUT /v1/students/:id/pin
      done.tsx               "Empezar la primera clase en este teléfono" | "Ir al inicio"
  (guardian)/
    home.tsx                 + SetupChecklist
    students/new.tsx         same StudentForm as onboarding step 4
    settings/
      index.tsx
      students/[id].tsx      edit + change student PIN
      devices.tsx            list + revoke
      consents.tsx           view, revoke, re-grant
      guardian-pin.tsx       change guardian PIN
  (student-mode)/
    setup-guardian-pin.tsx   first time only (M01-R09)
    pick-profile.tsx         avatar grid
    pin.tsx                  PIN pad for chosen student
    exit.tsx                 guardian PIN to leave student mode
    unlinked.tsx             M01-R14
    blocked.tsx              CONSENT_REQUIRED for students (M01-R16)
```

Route guard (root layout): resolves the mode from local state + `GET /v1/me`:
1. Device has a stored device secret → `(student-mode)` (guardian routes require `exit.tsx` first).
2. Guardian session without family → `onboarding/family`; family without students → `onboarding/student`.
3. Otherwise `(guardian)/home`.

## Screens

### Onboarding (4 steps)
- One step per screen, a 4-segment progress track (amber for current, mint for done), "Atrás" and "Continuar" (primary amber, full width on phone).
- **Family:** name ("Familia Rojas"), timezone preselected (America/Costa_Rica, changeable). The draft is kept in local storage (non-sensitive) until the consents call succeeds.
- **Consents (account):** two separate cards (`terms`, `privacy_policy`). Each card has a title, version chip ("v1.0"), 2-3 line plain summary, "Leer completo" link (opens in-app browser) and an unchecked checkbox. "Continuar" is disabled until both are checked. On continue: `POST /v1/onboarding {familyName, timezone, consents[]}` (BE-AUTH-01).
- **First student:** `StudentForm` (below) followed by its own consent cards (`minor_profile`, `ai_processing`) with the student's name in the text ("Autorizo a TutorIA a crear el perfil de Sofía…"). On submit: `POST /v1/students` with consents, then `PUT /v1/students/:id/pin`.
- **Done:** the student's avatar large, "Sofía está lista para su primera clase", two actions.

### StudentForm (shared by onboarding, add student, edit)
Sections on one scrolling screen with sticky "Guardar":
1. *Quién es:* name or nickname (hint "Solo nombre o apodo"), birth date (native date picker), grade (1.º-12.º), level chip auto-set from grade (1.º-6.º primaria, 7.º+ secundaria; avanzado chosen by the guardian), school (search with free-text fallback), primary language.
2. *Qué estudia:* subjects as chips (multi-select).
3. *Lo que le gusta:* interests as chips (fútbol, música, animales, espacio, dibujo, videojuegos, baile, naturaleza + "Otro"); copy explains interests make covers and examples personal.
4. *Cómo aprende mejor:* three toggles (más ejemplos, más visual, sesiones cortas).
5. *Su avatar:* grid of the illustrated set (3 columns phone, 6 tablet), selected tile lifted with amber ring (Lift-Not-Line).
6. *Su PIN:* PIN pad entry twice with match check; "Lo usará para entrar en modo estudiante".

### Setup checklist (guardian home)
- A panel above the rows: title "Completa la configuración", "2 de 4 listo", four rows with icon, label, state (check badge or "Pendiente") and chevron.
- Items and their completion signal: availability (`GET /v1/students/:id` has availability), calendar (any calendar connection or event; links to M02, shows "Pronto" if M02 is not shipped), student mode (any active device), notifications (push token registered for the guardian).
- "Ocultar" stores a local flag; Ajustes > "Configuración inicial" reopens it.

### Student mode
- **Setup guardian PIN** (first time in the family): explains why ("Para que solo usted pueda salir del modo estudiante"), PIN twice, then `POST /v1/devices` with a device name prefilled ("iPhone de Ana", editable) and platform.
- **Pick profile:** full-screen navy, "¿Quién va a estudiar?", avatars as large tiles (2 columns phone, 4 tablet) with the name below in the display face; a small lock "Modo encargado" in a corner opens `exit.tsx`. Primary level reads the title aloud on open (toggle in Ajustes).
- **PIN pad:** the chosen avatar on top, 4-6 dots, 3×4 keypad (keys ≥ 56 pt, display face digits), delete key and an "Entrar" key enabled from 4 digits (no auto-submit, so the API never has to reveal PIN length). Wrong PIN: dots shake once (none under Reduce Motion) + "Ese no es tu PIN. Intenta otra vez." Lockout: "Espera 15 minutos y vuelve a intentar" with the time from the API.
- **Exit:** same keypad, "PIN de encargado", "Olvidé mi PIN" link. After 5 wrong attempts or forgot: full sign-in (`signInWithOAuth`/password) then `guardian-pin.tsx` in reset mode.
- **Unlinked / blocked:** calm full-screen states with one action.

### Ajustes
Grouped lists (iOS inset grouped / Material list) for: Estudiantes, Dispositivos, Consentimientos, PIN del encargado, Configuración inicial. Destructive actions (revoke device, revoke consent) use the platform confirmation (iOS action sheet / Material dialog) and state the consequence ("Sofía no podrá tener clases hasta que lo vuelva a autorizar").

## Platform adaptation (adaptive)
- Navigation: native stack with large titles on iOS top-level screens; Material top app bar on Android; system Back and edge-swipe preserved (except the student-mode root, where Back does nothing and the lock is the only exit).
- Pickers: native date picker; consent checkboxes are Switch on iOS / Checkbox on Android only if accessibility labels stay identical (else Checkbox everywhere).
- Sign in with Apple shown first on iOS.
- Secure storage: `expo-secure-store` on native; on web, the device secret lives in memory + an httpOnly-cookie strategy to be decided before M1 ships (`apps/CLAUDE.md` §15).

## Data flow and API (contracts names are proposals)

| Screen | Calls | Contract schemas |
|---|---|---|
| Root guard | `GET /v1/me` | `MeResponse` |
| Consents (account) | `GET /v1/legal/versions`, `POST /v1/onboarding` | `LegalVersions`, `OnboardingRequest` |
| Student step / new | `POST /v1/students`, `PUT /v1/students/:id/pin` | `CreateStudentRequest`, `StudentPinRequest` |
| Setup guardian PIN | `PUT /v1/me/pin` (**new**), `POST /v1/devices` | `GuardianPinRequest`, `PairDeviceResponse` |
| Pick profile / PIN | `POST /v1/student-sessions` | `StudentSessionRequest/Response` |
| Exit | `POST /v1/me/pin/verify` (**new**) | `GuardianPinVerify` |
| Devices | `GET /v1/devices`, `DELETE /v1/devices/:id` | `DeviceList` |
| Consents | `GET /v1/consents`, `POST /v1/consents` | `ConsentList`, `ConsentRequest` |

Error mapping (codes from `packages/contracts/src/errors.ts`): `CONSENT_REQUIRED` → consent route / student blocked screen; `RATE_LIMITED` / PIN lockout → wait message with time; `UNAUTHORIZED` on a device token → refresh, then `unlinked` if revoked; `VALIDATION` → inline field errors; network → offline state with retry.

Query keys: `['me']`, `['students']`, `['student', id]`, `['devices']`, `['consents']`, `['legal-versions']`. Mutations invalidate `['me']` and the affected list.

## Components (new)
`OnboardingProgress`, `ConsentCard`, `StudentForm`, `ChipMultiSelect`, `AvatarGrid`, `PinPad`, `SetupChecklist`, `ModeLock`, `FullScreenState`. Each in `src/components/` with a Storybook story at phone/tablet/desktop and tests per the spec's ACs.

## Copy samples (es-CR, via i18n)
- Consent summary (`ai_processing`): "TutorIA usa inteligencia artificial para preparar las clases de Sofía con las fotos de su material. No usamos sus datos para entrenar modelos."
- PIN wrong (student): "Ese no es tu PIN. Intenta otra vez."
- Exit (guardian): "Ingrese su PIN de encargado para salir del modo estudiante."
- Unlinked: "Este dispositivo ya no está vinculado a la familia."

## Risks
- Contracts not ready → build against mocks in `src/api/mocks/` validated by the proposed schemas.
- Guardian PIN endpoint is new backend work; until it exists, `exit.tsx` falls back to full sign-in.
- Avatar illustrations depend on the illustrator; ship with 12 placeholders from the cover world.
- Web token storage strategy is undecided and blocks student mode on web.
