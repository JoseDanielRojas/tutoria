# TutorIA frontend: rules for Claude Code

> **Draft by Developer A (Errol).** To be opened in its own PR reviewed by both developers.
> Applies to `apps/app` (Expo universal: iOS, Android, Web) and `apps/admin` (Next.js).
> Complements the root `CLAUDE.md`. **If anything here conflicts with the root `CLAUDE.md` or a spec, they win**; flag the conflict instead of picking a side.

## 1. Before writing code

1. Read, in this order: `CLAUDE.md` (root) → `specs/frontend.md` → `DESIGN.md` (visual system and its named rules; `PRODUCT.md` for product context) → the feature spec (`specs/features/Mxx-.../spec.md`, `design.md`, `tasks.md`) → the schemas you will use in `packages/contracts`.
2. **No spec, no screen.** If the screen, flow or state you are asked for is not in a spec, stop and propose the spec change first.
3. Cite requirement IDs (`FE-SES-07`, `M5-R04`…) in the commit, the PR description and test names: `it('FE-SES-07 reuses clientTurnId on retry', …)`.
4. One task from `tasks.md` per PR; tick it in the same PR.

## 2. What the frontend may touch

| You may change | Only by proposing and flagging it | Do not touch |
|---|---|---|
| `apps/app`, `apps/admin`, `specs/frontend.md`, strings in `packages/i18n` | `packages/contracts` (both review), root `CLAUDE.md`, `specs/README.md` | `apps/api`, `packages/{ai,engine,db,calendar}`, `supabase/` |

- **Dependency rule:** `apps/app` and `apps/admin` import only `@tutoria/contracts`, `@tutoria/i18n` and `@tutoria/config`. Never `engine`, `ai` or `db`.
- **Do not invent contracts inside the app.** If a schema or field is missing, propose it in `packages/contracts`, say so explicitly in the PR and wait for José's review. Do not create "temporary" types in `apps/` that duplicate an endpoint.

## 3. Stack (FE-X-01)

**App:** latest stable Expo SDK · Expo Router (file-based) · TypeScript strict · NativeWind v4 · react-native-reusables · Reanimated + Gesture Handler · TanStack Query · Zustand (session screen state only) · expo-speech / expo-speech-recognition (Web Speech API on web) · Sentry.
**Admin:** Next.js (App Router) · shadcn/ui · TanStack Query · the same API client generated from contracts.

Do not add libraries outside this list without stating the reason in the PR (size, maintenance, web + native support).

## 4. `apps/app` structure

```
src/
  app/                    Expo Router routes (SDK 58 default location)
    (auth)/               welcome, sign-in, sign-up, onboarding/
    guardian/             (tabs)/ home, calendar, material, plan, reports; settings, students/[id]/, devices/, privacy/
    student/              pick-profile, pin, home, subjects/[id], topics/[id], session/[id], assessment/[id], plan, achievements
  api/                    client, queries, mutations, query keys, mocks/
  components/ui/          primitives
  components/tutor/       session zones
  components/answer/      one control per question type
  components/charts/
  features/<module>/      per-module hooks and logic (M1…M12)
  lib/                    i18n setup, Sentry + scrubbing, small helpers
  platform/               camera / speech / secure-store adapters (.native / .web)
  theme/                  tokens and level themes
```

- `guardian/` and `student/` are real URL segments, not `(groups)`: both areas have a home screen, and on web their routes must not collide (`/guardian`, `/student`).
- Routes (`src/app/`) are thin: they compose components and call hooks from `features/`. No `fetch` and no business logic in a route.
- Device capabilities (`camera`, `speech`, `secure-store`) are split as `*.native.tsx` / `*.web.tsx` **only** in `src/platform/` (FE-X-09).
- The platform is **adaptive** (`PRODUCT.md`): the TutorIA identity is the same everywhere, but navigation chrome, controls, gestures and type follow each OS (iOS HIG, Material 3, web). When a component must differ per OS, use `Component.ios.tsx` / `Component.android.tsx` / `Component.web.tsx` next to a shared `Component.shared.tsx` (logic and props); never branch with scattered `Platform.OS` checks inside one component.
- Minimum tap target: 44 pt on iOS, 48 dp on Android. Honor system Back, edge-swipe back, Reduce Motion and Dynamic Type / font scale.
- Named exports, no `default` (except where Expo Router or Next.js require it for routes and pages).

## 5. Data and network

- **We talk only to our API**, through the typed client generated from `packages/contracts` (FE-X-02). Supabase is used only for guardian login (Auth SDK) and signed-URL uploads. Never query the database, Claude, Voyage or any third party from the app.
- Every API response is validated with its Zod schema from contracts. If it fails, treat it as an error and report it to Sentry **with the endpoint name and ids only**, never the content.
- Errors are mapped by `error.code` (`packages/contracts/src/errors.ts`) to a message from `packages/i18n`. The server's `error.message` is never shown to the user.
- **TanStack Query** for server state; query keys are centralized in `src/api/`. Components never call `fetch` directly.
- **Zustand** only for local tutoring-session state (streaming messages, pending question, turn in flight).
- Mutations send an `Idempotency-Key` (BE-X-08).
- Dates: the API speaks UTC (ISO-8601). Convert with `date-fns-tz` using `families.timezone` for display. Never use the device time zone for day-based logic (plans, quiet hours).

### 5.1 Until `packages/contracts` exists
- Work against mocks in `src/api/mocks/` whose fixtures **must validate against the proposed schemas** for M1, so switching to the real backend breaks nothing.
- Mocks are never part of the production build (enabled by a development environment variable).

## 6. Tutoring stream (FE-X-03, FE-SES-*)

- A single hook, `useTutorStream()`, reads the SSE (`expo/fetch` on native, `fetch` on web) and validates **every** `TutorEvent` with Zod. No other code parses SSE.
- An unknown or malformed event is ignored and reported (event id and type). It must not break the screen.
- Every send carries a `clientTurnId` (uuid v7) kept until `turn.completed`. Retries and reconnects **reuse the same id** (FE-SES-07, FE-SES-09).
- Screen components come **only** from `ui.component` events. Never infer them from the tutor's text (FE-SES-04).
- Entering a session calls `GET /v1/sessions/:id` and rebuilds everything: messages, components, pending question and pillars. This must work on another device.
- On a dropped connection, show "Reconectando…" (from i18n), retry with backoff and resend the pending turn with the same `clientTurnId`.
- Help buttons are disabled while a turn is streaming. "Repetir en voz alta" is local TTS and **does not call the server** (FE-SES-02).

## 7. Questions, answers and grading

- **The app never knows the correct answer.** Question types sent to the client have no answer fields. If you ever see such a field in an API response, it is a bug: report it, do not use it.
- The app **does not grade**. The result always comes from `grading.result` (session) or from the `PUT …/answers/:questionId` response (assessment). The only local validation is that the answer is not empty.
- One control per type in `components/answer/` (FE-ANS-01…08), the same one in sessions and assessments (FE-ASM-01).
- Feedback is encouraging. No big red crosses or punitive language at primary level.
- Assessments save each answer as soon as it is given (FE-ASM-04). Mock exams show no feedback until submit.

## 8. Privacy and minors (non-negotiable)

- **Never** record student content: messages, extracted text, answers, photos, names or emails. This applies to `console.log`, Sentry (breadcrumbs, extras, user context) and analytics. Ids and event names only (FE-X-08).
- `console.log` is not allowed in committed code; use a logger that drops everything except ids in production.
- Photos (FE-CAM-*):
  - Resize to ≤ 2048 px on the long edge, JPEG quality ≈ 0.8, and strip EXIF location **before** upload.
  - Do not save them to the device gallery or to our own persistent storage after upload.
  - Material images are shown only through signed URLs from the API (≤ 10 min). URLs are not stored or cached beyond their validity.
  - Camera copy asks for pages, never faces.
- Forms: never ask for a national ID, address or photo of the minor. The student is a first name or nickname only (DB-31).
- Device tokens and secrets are stored only through the `src/platform/secure-store` adapter. Never in AsyncStorage or plain `localStorage`.
- Consents are shown separately, each with its version and a plain-language summary (FE-ONB-01). Never pre-checked.

## 9. Text and language

- **No user-facing text is hard-coded.** Everything comes from `packages/i18n` (es-CR first, en ready), enforced by a lint rule (FE-X-04).
- i18n keys, identifiers, comments and commits are in English. What the user reads is in Spanish.
- Tone: warm, short and concrete sentences at primary level, never comparing students. *(Pending: decide whether the guardian is addressed as "usted" or "tú"; until then, "tú" for the student and "usted" for the guardian.)*

## 10. Design, accessibility and experience

- Colors, typography, spacing and radii come **only** from `src/theme/`. No raw hex values or loose sizes in components.
- Level themes (FE-NAV-04): `primary` has larger type, more illustrations, shorter texts and a prominent read-aloud button; `secondary` and `advanced` are denser.
- Breakpoints (FE-X-06): `phone` < 768 px, `tablet` 768-1199, `desktop` ≥ 1200. Every screen is checked at all three.
- Accessibility (FE-X-05): every control has an `accessibilityLabel`, tap targets ≥ 44 pt, AA contrast, font size adjustable in 3 steps, and read-aloud wherever there is text at primary level. Drag and drop always has a button-based alternative (FE-ANS-05).
- **Every screen has loading, empty, error and offline states** (FE-X-07). A PR with a new screen missing them is not done.
- Healthy motivation (FE-STU-03): no leaderboards, no punishments, no mechanics that push for more screen time. Badges are for mastering topics, never for time in the app.
- Ask for notification permission after the user has seen the app's value, not at first launch (FE-NOT-01).
- Safety notices (`safety.notice`) are styled calmly, never as an error (FE-SES-10).

## 11. Student mode and roles

- Flow: pick profile (avatar) → PIN → student home (FE-NAV-02). PIN lockouts are shown from the API error code; the app keeps no counter of its own.
- Exiting student mode confirms the guardian's identity through a single function, `confirmGuardian()`, in `src/features/student-mode/`. It asks for the guardian PIN (`POST /v1/me/pin/verify`); a `PIN_LOCKED` error or "Olvidé mi PIN" falls back to a full guardian sign-in (M01-R13).
- `guardian/` and `student/` routes never share screens that show other students' data. A student sees only their own, even though the API also enforces it.

## 12. Admin panel (`apps/admin`)

- Only users with `profiles.role = admin` can sign in (FE-ADM-01).
- Opening a family's detail shows a banner saying the access is logged (FE-ADM-02). Safety-alert excerpts are shown only on an explicit click (FE-ADM-04).
- It does not share components with `apps/app` (different UI kits). It does share contracts and i18n.

## 13. Testing

| What | Tool | Must cover |
|---|---|---|
| `apps/app` components | Jest + React Native Testing Library | every answer control, the pillar bar, and loading / empty / error / offline states |
| `useTutorStream` | Jest with recorded SSE fixtures | resume, retry with the same `clientTurnId`, malformed events |
| Web e2e | Playwright against the web build + local API | onboarding, upload + confirm material, full session, quiz |
| Mobile e2e | Maestro (iOS and Android) | student PIN login, session with a photo answer |
| Visual | Storybook (web) | phone / tablet / desktop snapshots of `components/` |

- Tests live next to the code (`*.test.tsx`) and their names cite the requirement ID.
- *(Pending: confirm Jest in the app versus Vitest in the rest of the monorepo.)*

## 14. Git and PRs

- Branches `feat/<req-id>-<slug>`, `fix/<slug>`, `spec/<slug>`. Conventional commits: `feat(app): FE-SES-07 reuse clientTurnId on retry`.
- Small PRs (< 400 lines when possible), one task each, using `.github/pull_request_template.md`.
- If a PR touches `packages/contracts`, its title says so and both developers review it.

## 15. Pending decisions that affect the frontend

| Topic | Interim rule until decided |
|---|---|
| Stack (Expo universal vs Expo + Next.js for students) | Build with Expo universal (proposal in `docs/01-stack-recommendation.md`). |
| Design system and approved screens (Phase 0 exit condition) | Interim tokens in `src/theme/`; no visual polish until designs are approved. |
| `packages/contracts` does not exist yet | Mocks in `src/api/mocks/` validated against the proposed schemas (section 5.1). |
| Exiting student mode (guardian PIN) | Everything goes through `confirmGuardian()` (section 11). |
| Jest vs Vitest | Jest in `apps/app`. |
| "Usted" or "tú" for the guardian | "Usted" for the guardian, "tú" for the student. |
| Token storage on web | Only through `secure-store.web.ts`; define the strategy (memory + refresh) before M1. |
| Excel import for the calendar | Phase 1: iCal + CSV with a downloadable template (FE-CAL-02). |

## When unsure

Ask instead of guessing on pedagogy rules, minors' privacy, safety texts, contract changes, or anything that deletes data.
