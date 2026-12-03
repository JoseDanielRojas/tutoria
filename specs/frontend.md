# Frontend spec

Status: Draft for review · Owner: Developer A · Covers `apps/app` (Expo universal: iOS, Android, Web) and `apps/admin` (Next.js).
Related: `specs/backend.md` (endpoints, SSE events), `packages/contracts`, scope §7 (on-screen tutoring).

## 1. Tech and structure

| ID | Requirement |
|---|---|
| FE-X-01 | Expo SDK (latest stable), Expo Router (file-based), TypeScript strict, NativeWind v4, react-native-reusables primitives, Reanimated + Gesture Handler. One codebase for phone, tablet and browser. |
| FE-X-02 | Server state with TanStack Query; API client generated from `packages/contracts` (typed fetch wrapper). No direct calls to Supabase DB, Claude or any third party; only Supabase Auth SDK for guardian login and signed-URL uploads to Storage. |
| FE-X-03 | Streaming via `expo/fetch` (native) and `fetch` (web) reading SSE; one shared `useTutorStream()` hook parses `TutorEvent` with Zod. |
| FE-X-04 | All UI text from `packages/i18n` (es-CR first, en ready). No hard-coded strings (lint rule). |
| FE-X-05 | Accessibility: dynamic font sizes (3 steps), WCAG AA contrast, all controls have accessibility labels, tap targets ≥ 44 pt, read-aloud available everywhere text is shown for primary level. |
| FE-X-06 | Responsive breakpoints: `phone` < 768 px, `tablet` 768-1199, `desktop` ≥ 1200. |
| FE-X-07 | Errors: every screen has loading, empty, error and offline states. Network loss in a session shows "Reconectando…" and resumes (FE-SES-09). |
| FE-X-08 | Sentry with PII scrubbing; no student content in breadcrumbs. Analytics events (if enabled) contain ids and event names only. |
| FE-X-09 | Platform adapters isolated: `camera.native.tsx/.web.tsx`, `speech.native.ts/.web.ts` (expo-speech for TTS; expo-speech-recognition / Web Speech API for dictation), `secure-store.native.ts/.web.ts`. |

```
apps/app/
  app/                         Expo Router routes
    (auth)/  sign-in, sign-up, onboarding/
    (guardian)/  home, students/[id]/, calendar/, materials/, plan/, reports/, settings/, devices/, privacy/
    (student)/   pick-profile, pin, home, subjects/[id], topics/[id], session/[id], assessment/[id], plan, achievements
  src/
    api/          client, queries, mutations (TanStack Query keys)
    components/   ui/ (primitives), brand/ (logo), catalog/ (covers, rails, hero), progress/, guardian/, tutor/ (session zones, Frankie), answer/ (answer controls), charts/
    features/     per module logic hooks
    platform/     camera, speech, storage adapters
    theme/        tokens, level themes (primary / secondary / advanced), motion (X01)
```

## 1b. Brand and visual system

FRANKIE TUTORIA (`docs/brand/`, `docs/adr/0001-frankie-brand-identity.md`). Detailed in `specs/features/X01-frankie-brand/`.

| ID | Requirement |
|---|---|
| FE-BRD-01 | **Brand lockup:** "FRANKIE TUTORIA" in capitals, as a violet → blue → mint gradient SVG ending in mint on "IA", with a monochrome variant and an "F" isotype readable at 24 px (X01-R01). |
| FE-BRD-02 | **Tokens:** every visual value comes from `src/theme/`, with semantic roles (`primary` violet, `focus`/`progress` mint, `reward` yellow, `reinforce`, `danger`). WCAG AA is verified by a unit test (X01-R02). |
| FE-BRD-03 | **Type:** Plus Jakarta Sans for UI and reading, Barlow Condensed in capitals for hero and cover titles only, all scaling with font scale (X01-R03). |
| FE-BRD-04 | **Motion:** Reanimated with motion tokens (150-250 ms, hero 300 ms, lift 2-4 px, scale ≤ 1.03). Reduce Motion removes movement and keeps state; no autoplay, flashes or parallax (X01-R05). |
| FE-BRD-05 | **Covers:** 2:3 topic covers and 16:9 heroes from a fixed subject × interest library, with no text in the art, titles overlaid, and a fallback that never blocks. Covers are never generated per child, and no identifiable data goes to image generation (X01-R06, X01-R15). |
| FE-BRD-06 | **Tutor styles:** Frankie Amigable / Frankie Dinámico, chosen by the student and changeable without losing progress. The same engine, pillars, hints and grading apply; only art, animation and wording differ (X01-R10, X01-R11). |

## 2. Navigation and roles

| ID | Requirement |
|---|---|
| FE-NAV-01 | Guardian mode: Supabase session. Tabs: Inicio, Calendario, Material, Plan, Reportes, Ajustes. Student switcher at top when > 1 student. |
| FE-NAV-02 | Student mode on a paired device: profile picker (avatars) → PIN pad → student home. Exit student mode requires the guardian's password or PIN. |
| FE-NAV-03 | Student tabs: Hoy, Materias, Plan, Logros. Big "Continuar" button resumes the last active session. |
| FE-NAV-04 | Level theming: `primary` = larger type, more illustrations, shorter texts, read-aloud button prominent; `secondary`/`advanced` = denser layout. Values live in `src/theme/levels.js`; identity, colors and tap targets never change between levels (X01-R04). |
| FE-NAV-05 | Deep links from push notifications open the right screen (session, plan, exam, alert). |

## 3. Guardian flows (M1, M2, M3, M8, M10, M11)

| ID | Screen / flow | Requirements |
|---|---|---|
| FE-ONB-01 | Sign up + onboarding wizard | Account → family (name, timezone default America/Costa_Rica) → consents (separate checkboxes: terms, privacy, per-student profile, AI processing; each shows version and plain-language summary) → add first student → choose subjects → availability → pair device (optional) → push permission. Progress saved per step. |
| FE-ONB-02 | Add student | Name or nickname, birth date, grade, level (auto from grade, editable), school (search or free text), language, subjects, interests (chips), preferences (more examples, more visual, short sessions), PIN. |
| FE-CAL-01 | Calendar | Month/week/agenda views; filter by student; event types with colours/icons; add/edit manual event (type, subject, date/time, students, topics evaluated). |
| FE-CAL-02 | Import | Paste iCal URL, or upload `.ics`/`.csv` (downloadable CSV template) → preview table → confirm. Shows last sync and errors. |
| FE-MAT-01 | Upload material | Pick student + subject hint → camera with framing guide and light hint (FE-CAM) or gallery/PDF → multiple pages → upload progress → "Procesando…" (push/poll). |
| FE-MAT-02 | Confirm classification | Shows detected subject, topic (existing or new), 3-6 pillars (editable list), page thumbnails, legibility warnings with "Volver a tomar". Confirm or correct (scope AC). |
| FE-PLN-01 | Weekly plan | Week view per student; tasks with type, topic, duration; approve plan; drag to move (tablet/desktop) or "Mover" sheet (phone); skip. Availability editor. |
| FE-RPT-01 | Parent dashboard | Per student: coverage per subject (stacked bar: seen / assessed / mastered of total), topics to reinforce, upcoming exams with readiness, weekly minutes vs goal, streak, recent achievements. Mastery is shown as an estimate with its evidence count and last practice date («poca evidencia» when evidence is low). There is no single overall mastery percentage, and nothing is worded as an official grade (X01-R12). |
| FE-RPT-02 | Subject detail | Topic list with pillar mastery (status chips + score), mastery history line chart (from `mastery-history`), misconceptions in plain language. |
| FE-RPT-03 | Conversations | List of sessions; read-only transcript with the same rendering as the session (components shown inline). |
| FE-ALR-01 | Alerts | Safety alerts (top, red, with guidance text), pillars to reinforce, budget warnings. Mark reviewed. |
| FE-SET-01 | Settings | Family (quiet hours, timezone), notifications per recipient and type, devices (list, revoke), consents (view, revoke), privacy (export data → download link; delete student; close account, with typed confirmation). |

## 4. Student: tutoring session screen (M5, scope §7)

### 4.1 Layout

| ID | Requirement |
|---|---|
| FE-SES-01 | Four zones: **Conversación**, **Pizarra**, **Respuesta**, **Avance de la sesión**. Tablet/desktop: conversation left (≈ 45%), whiteboard right, pillar progress as a top bar, answer control docked under the conversation. Phone: pillar bar on top, whiteboard as a collapsible panel above the conversation (auto-expands when a new whiteboard arrives), answer control docked at the bottom. The chosen Frankie style appears in the conversation zone header and in the explanation player, with its state driven by session events. It is never shown during assessments or verification questions (X01-R11). |
| FE-SES-02 | Help buttons always visible: **No entendí**, **Dame una pista**, **Otro ejemplo**, **Repetir en voz alta**. The first three send `help` turns; the last reads the last tutor message with TTS (client only). Disabled while a turn is streaming. |
| FE-SES-03 | Tutor messages stream in token by token (`message.delta`), rendered as Markdown with inline/block KaTeX (`react-native-katex` on native, `katex` on web via a shared `<Formula>` component). |
| FE-SES-04 | `ui.component` events render immediately (no wait for text end). The app never infers components from text. |
| FE-SES-05 | The pillar bar shows each pillar's title and status (pending, in progress, understood ✓, to reinforce); updates on `pillar.updated` with a short animation. |
| FE-SES-06 | Whiteboard renders blocks: markdown, formula, material image (from signed URL, pinch-zoom), numbered steps, simple diagrams (Mermaid rendered on web; static image fallback on native in Phase 1). |
| FE-SES-07 | Optimistic student bubble on send; each send has a `clientTurnId` (uuid v7) stored until `turn.completed`; on retry the same id is reused (BE-TUT-02). |
| FE-SES-08 | Session summary card at the end: 3 ideas, achievement, next step, and "Hacer la evaluación" when `assessment_ready` (with an "unprepared" warning if applicable). |
| FE-SES-09 | Resume: entering a session calls `GET /v1/sessions/:id` and rebuilds the screen (messages, components, pending question, pillars). Works across devices. On SSE drop, reconnect with backoff and resend the pending turn with the same `clientTurnId`. |
| FE-SES-10 | `suggest_break` shows a friendly break card (pause and resume later). `safety.notice` shows the protocol message with help resources styled calmly (not as an error). |
| FE-SES-11 | Primary level: auto read-aloud toggle (on by default for grades 1-3), larger answer buttons, emoji/illustrations allowed in option rendering. |

### 4.2 Answer controls (`components/answer/`) — one per question type (scope §7.4)

| ID | Type | Control |
|---|---|---|
| FE-ANS-01 | single_choice / multiple_choice | Option cards (tap to select; multi shows checkboxes) + "Enviar" |
| FE-ANS-02 | true_false_justify | Two big buttons, then text/dictation field for "¿Por qué?" (required) |
| FE-ANS-03 | short_answer / open_answer | Text area + dictation button (mic). Dictated text is editable before sending. |
| FE-ANS-04 | fill_blanks | Sentence with inline inputs; math blanks use a math keypad |
| FE-ANS-05 | ordering / matching | Drag and drop (Reanimated + Gesture Handler); accessible fallback with up/down buttons |
| FE-ANS-06 | math_procedure | Step list editor (add step, math keypad, preview with KaTeX) **or** "Enviar foto del cuaderno" |
| FE-ANS-07 | photo_answer | Camera with framing guide → crop → upload → send `photo` input |
| FE-ANS-08 | read_aloud (Phase 2) | Placeholder only |

Every control: validates locally (non-empty), disables while sending, shows grading feedback inline (`grading.result`) with correct/incorrect styling that is encouraging, never red-cross-heavy for primary.

## 5. Student: assessments (M6, scope §7.5)

| ID | Requirement |
|---|---|
| FE-ASM-01 | One question per screen, progress "Pregunta 3 de 8", same answer controls as 4.2. |
| FE-ASM-02 | Practice mode: feedback after each question (why correct/incorrect, mini explanation). Mock exam: no feedback until submit; optional countdown timer; confirm before submit. |
| FE-ASM-03 | Results screen: score, pillars mastered vs to reinforce, per-question review, next-step button (review a pillar, another practice, finish). |
| FE-ASM-04 | Answers are saved per question (`PUT …/answers/:questionId`), so leaving and returning resumes. |

## 6. Student: home, plan, motivation (M8, scope §7.6)

| ID | Requirement |
|---|---|
| FE-STU-01 | Home "Hoy", presented as a finite streaming-style catalog (X01-R08), in this order:<br>1. A greeting with the student's Frankie.<br>2. A hero mission: the first pending task of today's plan, with a reason line (exam soon, to reinforce, review, next in plan).<br>3. The big "Continuar" for the last open session.<br>4. Rails: today's tasks, upcoming exams (countdown), to reinforce, and subjects with mastery indicators.<br><br>The plan and engine decide priority; the student's interests decide only the cover theme. |
| FE-STU-02 | Subjects → topics → topic page (pillars with status, "Empezar clase", "Practicar", "Simulacro" when an exam is near). Upload material entry point (students can upload too). Topics are shown as 2:3 covers with subject, duration and state; the topic (mission) page shows the objectives, duration, prerequisites and why it is recommended (X01-R09). |
| FE-STU-03 | Streak (days studied) and weekly goal ring. Badges for mastering topics and overcoming hard topics. No leaderboards, no punishments, no infinite-engagement mechanics. |

## 7. Camera and uploads (scope §11 image quality)

| ID | Requirement |
|---|---|
| FE-CAM-01 | Camera overlay with page frame guide and a low-light hint (from exposure metadata where available). |
| FE-CAM-02 | Client-side resize to ≤ 2048 px long edge, JPEG q≈0.8, strip EXIF location. |
| FE-CAM-03 | Upload with retry and progress; uploads continue if the user leaves the screen (background task on native where supported). |
| FE-CAM-04 | Never request or encourage photos of faces; copy text reminds to photograph only pages. |

## 8. Notifications

| ID | Requirement |
|---|---|
| FE-NOT-01 | Ask push permission after onboarding value moment (not at first launch). Register token with `POST /v1/push-tokens` for the guardian or the active student. |
| FE-NOT-02 | In-app notification list per user; tap opens the deep link. |

## 9. Admin panel (`apps/admin`, Next.js, M12)

| ID | Requirement |
|---|---|
| FE-ADM-01 | Login with Supabase Auth; only `profiles.role = admin`. |
| FE-ADM-02 | Families list (ids, plan, students count, AI spend this month, status); opening a family's detail is audit-logged and shows a banner saying so. |
| FE-ADM-03 | AI usage dashboard: spend per day/model/feature, top families, budget editor. |
| FE-ADM-04 | Safety alerts queue across families (status, severity, timestamps; excerpt shown only on explicit click, logged). |
| FE-ADM-05 | Reference curriculum editor (template topics/objectives per country, grade, subject). |

## 10. Testing

| Layer | Tool | Must cover |
|---|---|---|
| Components | Jest + React Native Testing Library | every answer control, stream parser, pillar bar |
| Stream hook | Vitest/Jest with recorded SSE fixtures | resume, retry with same `clientTurnId`, malformed events |
| Web e2e | Playwright against the Expo web build + local API | onboarding, upload+confirm, full session, quiz |
| Mobile e2e | Maestro flows on iOS and Android | student PIN login, session with photo answer |
| Visual | Storybook (web) for `components/` | phone/tablet/desktop snapshots |

## 11. Scope acceptance criteria owned by FE

Two students with separate profiles · calendar import + manual events visible to the student · photo → corrected classification · session pillars with verification · answer by tap, text, dictation and photo on phone, tablet and computer · help buttons change the next reply · one-question-per-screen assessment with results per pillar · resume on same or other device · dashboard coverage (seen/assessed/mastered) and topics to reinforce · push for daily session and upcoming exam · export and delete student data.
