# X01 Frankie brand and cinematic student experience: frontend

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José), Jose (approves, per specs/README.md)

**Refs**
- Scope: ALCANCE §7 (on-screen tutoring), §7.6 (home, plan, motivation), §10 (minors).
- System specs: FE-X-01, FE-X-05, FE-NAV-03, FE-NAV-04, FE-STU-01, FE-STU-02, FE-STU-03, FE-SES-01, FE-RPT-01, FE-BRD-01..06 (new).
- Brand: `docs/brand/frankie-brand-spec.md` (source `frankie-brand-spec.es.md`) and `docs/brand/frankie-product-deck.pdf`.
- Decision: `docs/adr/0001-frankie-brand-identity.md`.
- Design: `DESIGN.md` and `PRODUCT.md` (JoseDanielRojas/tutoria#2). The superseded rules are listed in the ADR.

> **Slice.** "X" marks a cross-cutting feature that is not one scope module. This spec covers the **visual system and the presentation** of the student and guardian surfaces in `apps/app`.
> - The four-zone session and its behavior stay in FE-SES-*.
> - The flows stay in their module specs (M05 tutoring, M08 home and plan, M10 reports).
> - Backend needs are listed in `design.md` under *Dependencies* for Developer B.

## Problem and goal

The app has a working dark "catalog" foundation, but its identity (one amber accent, a condensed poster face, one fixed tutor) does not match the brand the team has now defined. The brand is FRANKIE TUTORIA: a violet/blue/mint gradient logotype, yellow rewards, cinematic covers and two selectable tutor styles.

**Success**
- A child opens the app and finds a home that feels like their own streaming catalog. Its most prominent item is what they most need to study, and it says why.
- They pick the Frankie they like, and the lesson keeps the same objectives and rigor whichever Frankie teaches it.
- A guardian sees progress as evidence, not as a grade.

The motto for the team: *children fall in love with the experience; parents trust the system.*

## Users and scenarios

1. **Sofía (4.º grado) opens "Hoy".**
   - A greeting from her Frankie.
   - A hero mission: «Fracciones · con fútbol», 15 min, «Tu examen de Matemáticas es el jueves».
   - A big «Continuar» for yesterday's class, then finite rows: Para hoy, Próximos exámenes, Para reforzar, Mis materias.
2. **She opens Materias → Matemáticas.** She sees topic covers with their state, opens «Fracciones» and reads its objective, duration, prerequisites and why it is recommended, then taps «Empezar clase».
3. **First time in student mode,** Sofía chooses between Frankie Amigable and Frankie Dinámico. Later she switches from her profile, and her progress does not change.
4. **In a class,** her Frankie greets, listens, explains, thinks, gives a hint and celebrates. In a quiz the avatar is not on screen.
5. **Mateo (7.º grado, secondary level)** sees the same identity with a denser layout and fewer illustrations.
6. **Ana (guardian)** opens Reportes. For each subject she sees how many objectives are seen, assessed and mastered, each estimate with its evidence and last practice date. She does not see a single "78 %" number.
7. **On a slow connection,** covers show a fallback and the screen stays usable. Nothing waits on images.

## Requirements

| ID | Requirement (EARS) | Priority |
|---|---|---|
| X01-R01 | The app shall show the brand lockup "FRANKIE TUTORIA" in capitals, after the typographic concept (2026-12-03): FRANKIE large in the brand violet, and TUTORIA as one word centered under it, "TUTOR" in white and "IA" in mint. The logo uses these flat colors, not the gradient. It shall ship as an SVG component (`BrandLockup`) with a monochrome variant and an "F" isotype recognizable at 24 px: a white F with a mint neon smile and three mint neon sparks, inside a violet neon frame on the space blue ground tile (2026-12-03). Its accessible name is the product name. Until the final logotype is delivered, the lockup is set in the UI face at 800 and marked as interim. | Must |
| X01-R02 | Every color, font, size, radius, shadow and motion value shall come from `apps/app/src/theme/`, with semantic roles:<br>- `ground`, `surface-1..3`, `line`, `text`, `text-2`, `text-3`;<br>- `primary` / `on-primary` (violet, the single primary action per view);<br>- `focus` and `progress` (mint);<br>- `on-progress`;<br>- `reward` (yellow, celebrations only);<br>- `reinforce` / `on-reinforce`;<br>- `danger` (guardian-side destructive and form errors only);<br>- `brand-gradient` (logo and hero accents only, never text paragraphs or controls).<br><br>A unit test shall check WCAG AA contrast for every text/background pair the tokens declare. | Must |
| X01-R03 | The app shall bundle Plus Jakarta Sans for UI and reading text and Barlow Condensed 800 for cinematic titles (the hero title and cover titles, capitals allowed there only). All text shall scale with the font-scale setting (3 steps, FE-X-05). Body text is at least 16 px and labels at least 13 px. | Must |
| X01-R04 | The theme shall provide level themes `primary`, `secondary` and `advanced` (FE-NAV-04), chosen from the active student's `level`:<br>- **primary:** largest type ramp, illustration-rich covers and hero, read-aloud prominent;<br>- **secondary/advanced:** each text role steps down the ramp (never below the floor), spacing tightens one step and supporting illustration is reduced.<br><br>Identity, colors, covers and tap-target minimums do not change between levels. Guardian surfaces use the `secondary` density. | Must |
| X01-R05 | Motion shall use Reanimated with theme motion tokens:<br>- 150-250 ms for state transitions;<br>- 300 ms for the hero entrance;<br>- cards lift 2-4 px and may scale to at most 1.03 on focus/hover/press, without shifting the layout.<br><br>When Reduce Motion is on, lift, scale, entrance and avatar loops are removed and the state stays visible (ring and surface step). Nothing autoplays, flashes, or uses mandatory parallax. | Must |
| X01-R06 | A topic shall be shown as an `AdventureCover`:<br>- 2:3 art from the fixed cover library (subject × interest), with no text in the art;<br>- the title overlaid in text on a dark scrim;<br>- the subject (icon and name, neutral chip), the estimated duration when known, and its state as a word plus a shape (Pendiente / En práctica / Dominado ✓ / A reforzar).<br><br>The cover key is derived on the client from the subject code and one of the student's interests (stable per topic). A missing or slow image shows a subject-hue gradient fallback with the subject icon, and never blocks the screen. | Must |
| X01-R07 | `ContentRail` shall show a finite, titled horizontal row:<br>- at most 12 items, then a "Ver todo" link to the full list page;<br>- swipe on touch, previous/next buttons and arrow keys on web, visible focus;<br>- a label per item;<br>- a heading with the item count.<br><br>It shall never load more items while scrolling. | Must |
| X01-R08 | The student home "Hoy" (FE-STU-01) shall show, in this order:<br>1. A greeting with the student's Frankie (`TutorAvatar`, greeting state) and their name.<br>2. `HeroMission`: the first pending task of today's plan, with 16:9 art, its title, subject, objective, duration and a **reason line**, plus one primary action.<br>3. `ContinueLearningCard`: the big «Continuar» (FE-NAV-03), shown when there is an open session.<br>4. Rails: «Para hoy» (today's tasks), «Próximos exámenes» (`UpcomingExamCard` with a countdown in days), «Para reforzar» (objectives with status *to reinforce*), «Mis materias» (`SubjectTile` with `MasteryIndicator`).<br><br>The reason line comes from the planner: the task's kind and exam, and later its reason code. The client never ranks content on its own. | Must |
| X01-R09 | Materias (FE-STU-02) shall show:<br>- subjects as `SubjectTile`;<br>- a subject's topics as `AdventureCover`s;<br>- a topic (mission) detail with its cover, learning objectives, estimated duration, prerequisites when known, why it is recommended when it is in the plan, and the actions «Empezar clase», «Practicar» and «Simulacro» (when an exam is near). | Must |
| X01-R10 | The student shall be able to choose a tutor style, `friendly` («Frankie Amigable») or `dynamic` («Frankie Dinámico»):<br>- on the first entry to student mode (after the PIN), with `TutorStylePicker`;<br>- and change it at any time from their profile; the guardian can change it in Ajustes.<br><br>Changing it shall not change progress, plan, objectives, hints, difficulty or grading. The app shall not infer or show anything about the child from the choice. | Must |
| X01-R11 | `TutorAvatar` shall render the chosen style in eight states:<br>- greeting, listening, explaining, thinking, hint, celebrating, resting, recoverable error;<br>- the state is driven by the session events, never by the model's text.<br><br>In the session (FE-SES-01, four zones unchanged), Frankie appears in the whiteboard zone (M05-R08), as a teacher beside the board, and in the explanation player. Frankie never appears during assessments or verification questions. With Reduce Motion, the avatar is a still pose per state. | Must |
| X01-R12 | `GuardianProgressCard` (FE-RPT-01) shall show, per subject:<br>- coverage as three patterned segments (seen / assessed / mastered) with a sentence label;<br>- objectives to reinforce;<br>- the upcoming exam.<br><br>Each mastery estimate is labeled «estimado», with its evidence count and last practice date. When evidence is low (below the threshold in open question 6, proposed: fewer than 3 independent answers), it shows «poca evidencia» instead of a number. The card shall not show a single overall mastery percentage, nor wording that presents an estimate as an official grade. | Must |
| X01-R13 | Until an endpoint exists, a screen may run on mock data only through the existing `*Api` interfaces, with fixtures that are visibly labeled in development builds and never shipped as real content. Placeholder art (covers, Frankie styles) shall be marked as placeholder in code and in the asset folder. | Must |
| X01-R14 | The new surfaces shall not add infinite scroll, autoplay, random rewards, punitive streaks, leaderboards, "Mi lista" collections or any mechanic that pushes for more screen time (FE-STU-03). Celebrations (`reward` yellow) mark mastery and effort only. | Must |
| X01-R15 | No student name, photo, school or free text shall be sent to any image or cover generation, and covers are never generated per child. The student is shown by first name or nickname only. | Must |
| X01-R16 | Every new component and screen shall have loading (skeleton), empty, error, offline and slow-network states, all text from `packages/i18n`, accessibility labels and roles, tap targets ≥ 44 pt / 48 dp, and states conveyed by text or shape as well as color. | Must |
| X01-R17 | `TutorAvatar` shall animate each tutor style from one Rive runtime file bundled with the app (`assets/tutor/frankie_<style>.riv`). The app drives it only through the `Tutor` state machine on the `Frankie` artboard, by setting four inputs:<br>- `state` (number): the X01-R11 state, 0 greeting … 7 recoverable error;<br>- `talking` (bool);<br>- `viseme` (number, 0-9);<br>- `still` (bool).<br><br>The app shall not play animations by name or change the file's art. Each file embeds its images, is at most 1.5 MB, and is never fetched from the network. | Must |
| X01-R18 | While read-aloud (FE-SES-11) is speaking Frankie's message, the avatar shall move its mouth:<br>- `talking` is true, and `viseme` follows the text being spoken through a local text-to-viseme map timed to the speech;<br>- when the speech ends, is stopped or fails, `talking` returns to false and `viseme` to 0.<br><br>When read-aloud is off or silent, the mouth does not move. The text never leaves the device for this and is never logged. | Must |
| X01-R19 | While the `.riv` file loads, or when it fails to load or the Rive runtime is not available on the platform, `TutorAvatar` shall show the style's still image for the current state, with the same accessible label. With Reduce Motion, `still` is true and `talking` stays false, which gives the still pose of X01-R11. | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| X01-AC01 | Given the token file, when the contrast test runs, then every declared text/background pair meets WCAG AA (4.5:1 for body text, 3:1 for large text and UI components). | unit |
| X01-AC02 | Given `BrandLockup`, when it renders, then it exposes one accessible name, shows capitals in violet, white and mint ("IA"), and the 24 px isotype renders without clipping. | component |
| X01-AC03 | Given a student with a plan whose first pending task prepares for an exam in 3 days, when "Hoy" loads, then the hero shows that task with the reason «Tu examen … es en 3 días» and one primary action, followed by Continuar (if a session is open) and the four rails. | component |
| X01-AC04 | Given a rail with 20 topics, when it renders, then it shows 12 items and «Ver todo», scrolls by swipe, buttons and arrow keys, and never fetches more on scroll. | component |
| X01-AC05 | Given a cover whose image fails, when the rail renders, then the fallback art with the subject icon and the overlaid title appear, and the rest of the screen is interactive. | component |
| X01-AC06 | Given Reduce Motion on, when a cover gets focus and when the hero enters, then there is no lift, scale or entrance animation, and the focus ring is visible. | component |
| X01-AC07 | Given a student on their first student-mode entry, when they pick «Frankie Dinámico» and later switch to «Frankie Amigable» from the profile, then the avatar art changes and the plan, progress and topic states are unchanged. | component + e2e (task 14 of M01 / M05) |
| X01-AC08 | Given an assessment or a verification question, when it is on screen, then `TutorAvatar` is not rendered. | component |
| X01-AC09 | Given an objective with 2 independent answers, when the guardian card renders, then it shows «poca evidencia» and no percentage, and no overall percentage appears on the card. | component |
| X01-AC10 | Given a level change from `primary` to `secondary`, when "Hoy" renders, then text roles use the smaller ramp, never below 13 px, and tap targets stay ≥ 44 pt. | component |
| X01-AC11 | Given phone (360-430 px), tablet and desktop widths, when "Hoy", a mission detail, the style picker and the guardian card render, then nothing overflows, rails keep their side padding, and keyboard focus order follows reading order on web. | Playwright (web) + manual native |
| X01-AC12 | Given each of the eight avatar states, when `TutorAvatar` renders with a mocked Rive view, then the `state` input receives that state's number (greeting 0 … recoverable error 7). | component |
| X01-AC13 | Given read-aloud starts reading Frankie's message, when time passes, then `talking` is true and `viseme` changes; and when the speech ends or is stopped, then `talking` is false and `viseme` is 0. | component (fake speaker, fake timers) |
| X01-AC14 | Given Reduce Motion on, when read-aloud speaks, then `still` is true and `talking` stays false. | component |
| X01-AC15 | Given the `.riv` file fails to load, when `TutorAvatar` renders, then the current state's still image shows with the same accessible label. | component |
| X01-AC16 | Given a Spanish sentence, when the text-to-viseme map runs, then vowels, lip consonants (m, b, p, v), f, tongue consonants and pauses map to the visemes in `design.md` *Lip movement*, and letters with no sound (h) add none. | unit |

## Out of scope

- **Content generation:**
  - video and audiovisual lessons;
  - AI-written narrative titles;
  - image generation for covers or whiteboards.

  Each needs its own spec.
- **Navigation:**
  - an «Explorar» or «Frankie» tab (FE-NAV-03 stays);
  - a "themed universes" catalog (needs a `Theme` model).
- An optional light theme for the guardian panel.
- **Voice:** TTS voice, speed and subtitle preferences per style (`AvatarPreference.voice/pace/captions`). Read-aloud stays as in FE-X-05 / FE-SES-11.
- Final art for the logotype, the two Frankie styles and the cover library: these are design deliverables, not code.
- **Exact lip sync** from phoneme timings. Device voices do not report which sound is playing, so X01-R18 approximates from the text. Exact sync would need server-side speech with timing marks (a backend change), in its own spec.

## Open questions

1. **Product name in running text** (Jose): «Frankie TutorIA» (current, M01-R16) or «Frankie Tutoría» (brand spec).
2. **Commercial names of the styles** (Jose): «Frankie Amigable» / «Frankie Dinámico» are interim.
3. **Final typeface** (Jose): Plus Jakarta Sans or Nunito Sans.
4. **Guardian control over the style** (Jose, pedagogy): can the guardian only change the style, or also lock it?
5. **Cover library size** (design): 5 subjects × 12 interests = 60 covers plus 16:9 hero crops. A smaller first set, such as the pilot subjects only, may be enough.
6. **Low-evidence threshold** (Jose, pedagogy, with Developer B for BE-ENG-01): below how many independent answers is an estimate shown as «poca evidencia»? Proposed: 3.
7. **Rive and the Expo workflow** (Jose and Developer B): the Rive runtime for React Native has native code, so the app no longer runs in Expo Go and the team uses development builds. Is that acceptable? The alternative is stills only (X01-R19) until a release needs the animation.
8. **Rive on web** (Developer A verifies in task 6b): if the React Native runtime does not run on Expo web, web uses Rive's web runtime behind the same component, or the stills. Proposed: the stills first, since the session also works without the animation.
9. **Frankie Amigable art** (Jose, brand): approve the assembled character in `art/frankie/frankie_friendly.riv` (8 states, blink, 10 mouths, arm waving only in greeting) before it ships.
10. **Rive splash screen** (Jose, money): a file exported from a free Rive account plays a short Rive splash (a black square with the Rive logo) before Frankie appears, on every load. Only a paid Rive workspace exports without it. Options: pay for the workspace before release, or accept the splash during the pilot. The app must not hide or skip it.
11. **Frankie's place and size in the session** (Jose, design): the trial (2026-12-16) compared three placements: (A) the conversation header at 64/48 px, which this spec said before; (B) the whiteboard header at 72/48 px, which M05-R08 and the built screen use; (C) a teacher beside the whiteboard. At A and B sizes Frankie reads as an icon, not as a teacher. Errol proposes C, now written in X01-R11 and the design: on tablet and desktop, Frankie stands to the left of the whiteboard at 200 px; on the phone, he leads the whiteboard header at 120 px. The board keeps its space and the phone's «Ocultar» still works.
