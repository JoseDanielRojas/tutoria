# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

One Expo universal codebase (iOS, Android, Web). Confirmed by Developer A (2026-12-01): the app should adapt its design language to each operating system (iOS conventions on iPhone/iPad, Material conventions on Android, web conventions in the browser) rather than look identical everywhere. The TutorIA identity (name, color, voice, illustration) stays constant across platforms.

## Stack

Expo SDK + Expo Router, TypeScript strict, NativeWind v4, react-native-reusables, Reanimated + Gesture Handler (`specs/frontend.md` FE-X-01). Admin panel: Next.js + shadcn/ui. Stack is a proposal pending agreement by both developers (`docs/01-stack-recommendation.md`).

## Users

- **Students, primary through advanced** (Costa Rica, Spanish UI; grades 1-13 allowed by the schema). **Design priority: primary level (ages 6-12)**, confirmed by Developer A. Secondary and advanced levels get a denser, more sober treatment on top of the same identity.
  - Job: take a lesson on the topic they are seeing at school, answer questions, take quizzes, follow their study plan.
  - Situation: at home after school, on a family phone or tablet (paired device in "student mode", PIN login) or a computer; young children may use it with or without an adult nearby (minimum unsupervised age is still undecided).
- **Guardians (parent / encargado)**, account owners.
  - Job: set up the family, give consents, photograph books and notebooks, connect the school calendar, approve the weekly plan, check progress and alerts.
  - Situation: short, task-driven visits on a phone, plus occasional review on a computer.
- **Platform admins** (separate Next.js panel): families, AI cost, safety alerts, reference curriculum.

## Product Purpose

Frankie TutorIA ("Tutor + IA") is an AI tutor that turns photos of the student's own books, notebooks and worksheets into lessons, quizzes and a study plan aligned with the school calendar, and shows guardians coverage and progress per subject. Success for the MVP: a family registers a child, loads the calendar and photos of material, and the student gets lessons, assessments and a per-topic progress report (scope §1, §13).

## Positioning

Not a generic chat: every lesson is built from the student's own class material (it cites "como dice tu libro en la página 45"), follows a fixed pillar cycle (diagnose → explain → verify → change approach up to 3 times → guided practice → independent practice), and never advances until the student shows they understood. Plans count back from real exam dates in the school calendar.

## Operating Context

- Material comes in as phone photos of printed and handwritten pages, often multi-page, sometimes poorly lit.
- A tutoring session is a 10-15 min (primary) or 20-30 min (secondary) class on screen with four zones: conversation, whiteboard, answer area, session progress (pillars). Help buttons always visible: No entendí, Dame una pista, Otro ejemplo, Repetir en voz alta.
- Answers by tap, typing, dictation, drag-to-order, math step entry, or a photo of handwritten work.
- Assessments: one question per screen, practice mode and mock-exam mode.
- Guardians receive push reminders and alerts; they approve or move the weekly plan.

## Capabilities and Constraints

- UI language: Spanish (es-CR) first, English ready; all strings via `packages/i18n`.
- Math rendered with KaTeX; tutor text in Markdown; streaming responses.
- Accessibility: dynamic type (3 steps), WCAG AA, tap targets ≥ 44 pt, read-aloud at primary level (`FE-X-05`).
- Breakpoints: phone < 768, tablet 768-1199, desktop ≥ 1200.
- Privacy of minors: no faces, national ID or address collected; student shown by first name or nickname; nothing personal in logs.
- Undecided: pilot grades and subjects, minimum unsupervised age, tone of address for guardians (interim: "usted" for guardians, "tú" for students), final stack agreement.

## Brand Commitments

- The product name is **Frankie TutorIA** (decided by Developer A, 2026-12-02). "IA" is always capitalized so the wordplay (tutoría + inteligencia artificial) reads in the logo, the app and all communication (scope, opening line).
- **Frankie is also the tutor.** The fixed teacher character who explains, asks and praises is called Frankie, and speaks in the first person ("Soy Frankie"). Copy names the tutor as Frankie, never as "la IA" or "el sistema". Frankie comes in two selectable presentation styles, **Frankie Amigable** (warm, patient, step by step) and **Frankie Dinámico** (curious, challenges and experiments). The student chooses; both styles share the same engine, pillars, hints and grading, and nothing is inferred about the child from the choice.
- **Brand identity: FRANKIE TUTORIA** (`docs/brand/`, brand spec v1.0 and product deck, 2026-12-02; decisions in `docs/adr/0001-frankie-brand-identity.md`).
  - Night-blue ground with violet, electric blue and mint, plus yellow for celebrations.
  - The logo is FRANKIE TUTORIA in capitals, in one gradient that ends in mint on "IA".
  - Cinematic covers and finite rails.
  - Slogan: «Nunca estudias solo». To guardians: «Su propio tutor. Tu tranquilidad.»
  - Never promise grades or guaranteed results.
  - Pending approval: the final logotype, the avatar art, the typeface, and the product name in running text («Frankie TutorIA» today vs «Frankie Tutoría» in the brand spec).
- Voice: a warm, patient private teacher, not a chat. Short sentences at primary level, praises effort and reasoning, never compares students, never judges an error.

## Evidence on Hand

- Scope document: `docs/ALCANCE.pdf`. Specs: `specs/frontend.md`, `specs/backend.md`, `specs/database.md`.
- No real users, testimonials, screenshots, illustrations, mascots or school partnerships exist yet. Do not fabricate them. The brand deck (`docs/brand/frankie-product-deck.pdf`) contains concept renders of Frankie, covers and screens with fictitious data; they are not production art or real results.

## Product Principles

1. **The student's own material is the lesson.** The book page or notebook photo is a first-class object on screen, not an attachment.
2. **Understanding before progress.** The interface always shows where the student is in the pillar cycle and never celebrates speed over comprehension.
3. **Calm motivation.** Streaks, goals and badges for mastery only; no leaderboards, punishments, or mechanics that push for more screen time.
4. **Safe by default for minors.** Privacy, safety notices and guardian oversight are designed in, styled calmly, never as afterthoughts or errors.
5. **One family, many levels.** The same product must feel right for a 7-year-old and for their guardian; level theming adapts density and tone, not the identity.
6. **Children fall in love with the experience; parents trust the system.** The cinematic presentation never outranks the academic priority: what the engine and the plan say the student needs comes first, and the screen says why.

## Accessibility & Inclusion

Children who are still learning to read (grades 1-3): read-aloud on by default, larger answer targets, short texts, icons paired with words. WCAG AA contrast, dynamic type, screen-reader labels on every control, a button alternative to every drag interaction.
