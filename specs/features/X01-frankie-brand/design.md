# X01 Frankie brand: design

The visual and token decisions behind these choices are recorded in `docs/adr/0001-frankie-brand-identity.md`.

## Theme (`apps/app/src/theme/`)

The theme files stay CommonJS, so `tailwind.config.js` keeps reading them.

| File | Content |
|---|---|
| `tokens.js` | Base tokens. Colors are renamed to semantic roles (X01-R02), and `fontFamily` adds Plus Jakarta Sans (`sans`, `sans-semibold`, `sans-bold`, `sans-extrabold`). |
| `levels.js` | Level themes `primary` / `secondary` / `advanced`: the type ramp per level, a spacing step, and illustration density flags (X01-R04). |
| `motion.js` | Durations (`fast` 150, `base` 200, `slow` 250, `hero` 300 ms), easing, lift distances (2 / 4 px) and the 1.03 scale cap (X01-R05). |
| `contrast.test.ts` | WCAG ratio for every declared text/background pair (X01-AC01). |
| `LevelThemeProvider.tsx` + `useLevelTheme()` | Reads the active student's `level`. Guardian screens use `secondary`. |

The first brand values below come from the brand spec. **(derived)** marks values the brand spec does not give; they are tuned in task 1 until the contrast test passes.

| Role | Value | Use |
|---|---|---|
| `ground` | `#040714` | App background: night blue, under the night sky glow (night theme, 2026-12-15; was `#05051D`) |
| `surface-1` | `#1A1D2B` (derived, graphite navy) | Panels, nav, dock, cards |
| `surface-2` | `#242838` (derived) | Lifted/focused tile, options, chips |
| `surface-3` | `#30354A` (derived) | Tracks, selected option, disabled fills |
| `line` | `#3B4157` (derived) | 2 px outlines on pending tiles and inputs |
| `text` / `text-2` / `text-3` | `#F9F9F9` / `#C4C8D6` / `#9AA1B5` (derived, AA on `surface-2`) | Primary text, secondary text, and placeholder/inactive text |
| `primary` / `on-primary` | `#6254E8` / `#FFFFFF` (5.3:1) | The single primary action per view |
| `primary-press` | derived | Pressed or hover state of the primary fill |
| `focus` / `on-focus` | `#4CC9F0` / `#04202B` (derived) | Night cyan: focus ring, the selected or current item's ring, checked boxes (night theme, 2026-12-15; was mint) |
| `progress` / `on-progress` | `#38D9B5` / `#0B2A23` (derived) | Progress fills and mastered, always with a check and a word |
| `reward` / `on-reward` | `#FFCA68` / dark ink (derived) | Celebrations only |
| `reinforce` / `on-reinforce` | `#FF8A5C` / `#2A0F04` (kept) | «A reforzar», always with the word |
| `danger` | `#FF8291` | Guardian-side destructive confirmations and form errors only |
| `brand-gradient` | `#6254E8` 0-55 % → `#338BCB` 80 % → `#38D9B5` 100 %, at 100° | The hero accent stroke only; the logo uses flat colors (X01-R01) |
| `subjectArt` | unchanged (art only) | Cover art and fallbacks |
| radius | `card` 12, `control` 10, `pill` 999 | Cards and covers, controls, chips (night theme, 2026-12-15; was 16 / 12) |

### Night theme (2026-12-15)

The look takes the mood of a streaming catalog at night: a near-black blue ground lit from above, graphite cards with depth, and a white ring that lifts what you point at. Violet stays the brand and the one primary action; cyan is the cool accent; mint keeps its single meaning, progress. Nothing of another product's identity (logos, type, art) is used. Effects live in `apps/app/src/theme/effects.ts` and use React Native's own `boxShadow` and background gradients, with no new dependency.

| Effect | Value | Use |
|---|---|---|
| Night sky | Radial glow at the top center: violet `#6254E8` at 30 % fading through cyan `#4CC9F0` at 10 % to clear by 70 % of the height, over `ground` | The background of every full screen |
| Card | Vertical gradient `#252938` → `surface-1`, 1 px hairline `#F9F9F9` at 8 %, shadow `0 12px 20px -12px` black 75 % | Rows, tray pages, panels |
| Lift | 2 px ring `#F9F9F9` at 85 % and a deep shadow (`0 26px 30px -10px` black 69 %), scale 1.02 (covers 1.04, within the motion cap) | A card or cover on hover, focus or press |
| Primary glow | Violet gradient `#7466FF` → `#5A4BE0`, inner top highlight, a thin cyan lower edge and a violet glow below | The one primary button |
| Glass bar | `ground` at 72 % with a 14 px blur and a top hairline | The web tab bar and other edge-docked chrome |
| Cover fade | Bottom-up fade from `ground` at 85 % to clear at 55 % | Cover titles over art |

The lift ring is white, not cyan, so it reads on any cover art; keyboard focus uses the cyan `focus` ring.

### Type ramp, primary level

The size steps are kept from DESIGN.md; the faces change.

| Role | Face | Size / line height |
|---|---|---|
| `hero` | Barlow Condensed 800, capitals | 48 / 46 (phone 36 / 35) |
| `cover-title` | Barlow Condensed 800, capitals | 22 / 22 |
| `title` | Plus Jakarta Sans 800 | 30 / 36 (phone 26 / 32) |
| `row` | Plus Jakarta Sans 800 | 20 / 26 |
| `action` | Plus Jakarta Sans 800 | 20 / 24 |
| `lead` | Plus Jakarta Sans 500 | 20 / 30 |
| `body` | Plus Jakarta Sans 400 | 17 / 26 |
| `secondary` | Plus Jakarta Sans 600 | 15 / 21 |
| `caption` | Plus Jakarta Sans 600 | 13 / 18 (the floor) |

`secondary` and `advanced` step each role down one size, never below `caption`.

Migration of the existing components: `bg-accent` becomes `bg-primary` on the primary button, `accent` rings and focus become `focus`, and the `ok` state becomes `progress`. This is one mechanical PR (task 1). The existing tests keep passing because they assert roles and text, not colors.

## Components

The names follow the repo conventions. The table maps them to the names in the brand spec and in the request.

| Component | Folder | Brand / request name | Data |
|---|---|---|---|
| `BrandLockup`, `BrandIsotype` | `components/brand/` | BrandLockup | none |
| `HeroMission` | `components/catalog/` | HeroBanner / HeroMission | `StudyTask` + `Topic` + subject + reason |
| `AdventureCover` | `components/catalog/` | AdventureCard / MissionCard | `Topic`, `ObjectiveMastery[]` (state), cover key |
| `ContentRail` | `components/catalog/` | ContentCarousel / ContentRail | generic children |
| `SubjectTile` | `components/catalog/` | SubjectCard / SubjectTile | `SubjectProgress` |
| `MasteryIndicator` | `components/progress/` | MasteryIndicator / MasteryBar | coverage counts, or one `ObjectiveMastery` |
| `ContinueLearningCard` | `components/catalog/` | ContinueLearningCard | open session (see dependency B4) |
| `UpcomingExamCard` | `components/catalog/` | UpcomingExamCard | calendar exam event + readiness |
| `TutorAvatar` | `components/tutor/` | TutorAvatar / TutorStage | `tutorStyle` + state |
| `TutorStylePicker` | `components/tutor/` | AvatarSelector / AvatarPicker | `tutorStyle` |
| `GuardianProgressCard` | `components/guardian/` | GuardianProgressCard | `ProgressResponse`, `MasteryResponse` |
| `Skeleton`, `EmptyState`, `ErrorState` | `components/ui/` | the brand's Skeleton / EmptyState / ErrorState | none |

**Naming.** The brand's "AvatarSelector" is named `TutorStylePicker` on purpose: `AvatarGrid` (M01) already picks the **student's own** avatar (`students.avatar`), and the two must not be confused in code or copy.

### The cover key (X01-R06)

`coverKey = <subjectCode>-<interestId>`.
- The interest is the student's interest at index `topic.position mod interests.length`, so the key is stable per topic and varies along a subject.
- Art lives in `apps/app/assets/covers/<coverKey>.{webp,png}`, loaded with `expo-image`: lazy below the first viewport, with a blurhash placeholder when one exists.
- A missing key falls back to the `subjectArt` gradient with the subject icon.

No backend change is needed for v1. Option B5 below would move the choice to the server later.

### Reason line (X01-R08)

It is derived from the task on the client, as a deterministic mapping of server data:

| Task | Reason line |
|---|---|
| `eventId` set and the event within 7 days | «Tu examen de {materia} es {día}» |
| `kind = review` | «Repaso para no olvidar» |
| `kind = practice` | «Práctica para afianzar» |
| An objective to reinforce | «Para reforzar {objetivo}» |
| Otherwise | «Lo siguiente de tu plan» |

Once B3 lands, the server's `reasonCode` replaces this mapping. The wording stays in i18n.

### Session placement (X01-R11)

FE-SES-01 is unchanged. `TutorAvatar` is the teacher at the board, in the whiteboard zone (M05-R08); open question 11 waits on Jose:
- tablet and desktop: Frankie stands to the left of the whiteboard blocks at 200 px, aligned to the bottom of the zone, with the board title and caption above both;
- phone: Frankie leads the whiteboard header at 120 px, next to the title, the caption and «Ocultar», so he stays on screen when the board is hidden;
- its state follows the stream: `message.delta` → explaining; waiting for the student → listening; a `help` hint → hint; `pillar.updated` understood → celebrating; `suggest_break` → resting; a stream error → recoverable error.

The explanation player keeps its avatar slot (DESIGN.md) and uses the chosen style. Neither slot renders on assessment or verification screens.

### Rive avatar (X01-R17, X01-R19)

Rive is the animation format for the avatar. This settles DESIGN.md open item (2) for the avatar; the animation bank stays open, and task 9 updates DESIGN.md.

**The file contract.** Every style file has the same shape, so `TutorAvatar` does not know which style it draws:

| Part | Value |
|---|---|
| File | `apps/app/assets/tutor/frankie_<style>.riv` (`friendly`, `dynamic`), images embedded, ≤ 1.5 MB |
| Artboard | `Frankie`, 512 × 512, transparent |
| State machine | `Tutor` |
| `state` (number) | 0 greeting · 1 listening · 2 explaining · 3 thinking · 4 hint · 5 celebrating · 6 resting · 7 error. Same order as the session's `AvatarState`, mapped by a table, never by array position |
| `talking` (bool) | the mouth follows `viseme` while true, and rests otherwise |
| `viseme` (number) | 0-9, see *Lip movement* |
| `still` (bool) | one still pose: no loops, blink or mouth |

The file owns the motion per state (idle bob, blink, the arm), so changing the art never changes app code. The working source is `art/frankie/` (`README.md` documents the rig).

**Component.**
- `TutorAvatar` keeps its props (`state`, `tutorStyle`, `size`) and its accessible label.
- Inside, a `RiveTutor` view sets the inputs on each change. When Reduce Motion is on, it sets `still` and never sets `talking`.
- Until the file reports it loaded, and on any load error, the component shows the still image instead (X01-R19): `apps/app/assets/tutor/<style>/<n>_<state>.webp`, the same eight stills that `art/frankie/<style>/states/` holds.
- On web, the stills, until open question 8 is answered.

**New dependency.** `@rive-app/react-native` (MIT). It has native code, so it needs a development build instead of Expo Go (open question 7). It is added in task 6b, only after the human approves it.

### Lip movement (X01-R18)

Device voices (`expo-speech`) say when speech starts and ends, but not which sound is playing. The mouth is therefore approximate: a schedule built from the text, started and stopped by the speech events.

- `textToVisemes(text)` (pure, in `features/session/`) turns the text being read into a list of `{ viseme, ms }`.
- `useLipSync` plays that list while the `Speaker` reports the segment is speaking. On end, stop or error, it sets `talking` false and `viseme` 0.
- Where the platform reports word boundaries, the schedule jumps to that word to stay in step.
- The `Speaker` interface (app-internal, not `packages/contracts`) gains start and end callbacks per segment. Nothing is logged (M05-R22).

**Map for Spanish** (English segments use the same map on their letters):

| Viseme | Mouth | Letters |
|---|---|---|
| 0 | rest | spaces, punctuation, digits read as pauses |
| 1 | A | a, á |
| 2 | E | e, é, i, í, y as a vowel |
| 3 | O | o, ó |
| 4 | U | u, ú, ü |
| 5 | M/B/P | m, b, p, v (in Spanish v sounds like b) |
| 6 | F/V | f |
| 7 | L | l, t, d, n, ñ |
| 8 | S | s, z, x, c before e/i, ch, ll, y before a vowel |
| 9 | R | r, rr, j, g, k, q, c otherwise |

h adds nothing, and a repeated viseme is merged.

**Timing (start values, tuned by eye in task 6b):** about 60 ms per letter, 120 ms for a space or comma, and 300 ms for a full stop or question mark, all scaled by the speech rate.

## Dependencies (Developer B)

None of these changes `packages/contracts`, the engine or the database without Developer B. Contract changes are reviewed by both developers (CLAUDE.md).

| ID | Need | Proposal | Blocks |
|---|---|---|---|
| **B1** | Persist the tutor style | `students.tutor_style text not null default 'friendly' check (tutor_style in ('friendly','dynamic'))`. It goes in `StudentMe` / `Student`, editable by the student for themself and by the guardian (`PATCH /v1/students/:id`, or `PATCH /v1/me/student` for the student session). There is no new table, so no new RLS case beyond the existing `students` policies, but the RLS test must cover the student updating only their own `tutor_style`. | X01-R10, tasks 6-7 |
| **B2** | The style in the tutor's wording | A short style block in the cached system prompt, chosen by `tutor_style`. It changes tone and examples only (Friendly: unhurried, step-by-step, reassuring; Dynamic: challenges, experiments, curiosity). It never changes the pillar flow, the hint policy, difficulty or grading (`packages/engine` stays the source of truth). Needs eval cases in `packages/ai/evals/` for both styles and a passing `pnpm evals` run: **this costs money, so ask first**. Model ids stay in `models.ts`. | X01-R10 (the wording part) |
| **B3** | Recommendation reason | `StudyTask.reasonCode: 'exam_soon' \| 'reinforce' \| 'spaced_review' \| 'prerequisite' \| 'next_in_plan'`, set by the deterministic planner (BE-PLN-*) when it builds the plan. The client renders the text from i18n. | Optional for v1 (client mapping above) |
| **B4** | Last open session for «Continuar» | The student has no endpoint that lists their open sessions (`GET /v1/students/:id/conversations` is guardian-only). Proposed: `GET /v1/students/:id/sessions?status=active,paused&limit=1` → `{ sessions: [{ id, topicId, subjectId, updatedAt, pillarsDone, pillarsTotal }] }`. | X01-R08 (ContinueLearningCard) |
| **B5** | Cover key on the server (later) | `Topic.coverKey` chosen by the server, so web and native always agree and the art set can change without an app release. | No, later |
| **B6** | Subject catalog (already requested in M01) | `GET /v1/subjects` → `{ subjects: [{ id, name }] }`. | M01 subject chips |

Other dependencies:

- **Already in place:**
  - `ObjectiveMastery.evidenceCount` and `lastPracticedAt` (progress contract) cover X01-R12;
  - `ProgressResponse.subjects` covers the coverage bars;
  - the interests (`students.interests`, `interestOther`) already reach the tutor (BE-TUT-03), which covers the narrative personalization of examples.
- **Needs confirmation from Developer B:** whether `evidenceCount` counts only independent answers (not guided practice), as the brand spec defines evidence. If not, the low-evidence rule (open question 6) needs an `independentEvidenceCount`.
- **Narrative themes:** the deck's themes «civilizaciones antiguas» and «misterio de palabras» are not in `INTEREST_IDS`. In v1 the narrative theme is the student's interest. A separate `Theme` model is out of scope.

## Assets (design, not code)

- **Logotype and isotype:** SVG, monochrome variant, readable at 24 px.
- **The two Frankie styles:** per style, one Rive file with the contract in *Rive avatar*, plus 8 stills (WebP, transparent) for the fallback.
  - Frankie Amigable is assembled: `art/frankie/frankie_friendly.riv` (1.1 MB), waiting for Jose's approval (open question 9).
  - Frankie Dinámico: the pieces are cut (`art/frankie/dynamic/`); the rig is still to do.
- **The cover library:** 2:3 art without text per `subjectCode × interestId` (5 × 12 = 60), plus 16:9 hero crops.
  - A pilot subset is enough to start (open question 5).
  - Never per child, never with identifiable data.
- **App icon and splash** from the isotype, at release time.

Until the art arrives, `assets/covers/_placeholder/` and `assets/tutor/_placeholder/` hold synthetic placeholders: subject-hue gradients and simple shapes, labeled as placeholders. The deck renders are not used as assets.

## Risks and alternatives

- **The brand spec is newer than DESIGN.md.**
  - Rewriting DESIGN.md before the theme exists would describe an intention, not the shipped system.
  - Alternative taken: a banner in DESIGN.md lists the superseded rules now, and task 9 rewrites DESIGN.md from the built theme and components.
- **Plus Jakarta Sans for reading on every platform** gives up the "native reading face" rule. It is mitigated by font-scale support and a 16-17 px body. If tests with children show problems, Nunito Sans is the brand's alternative (open question 3).
- **Mint for both focus and mastered** could blur states. Mastered always carries a check and a word, and focus is a ring, never a fill.
- **Two tutor styles could drift pedagogically** through prompt wording. B2 keeps the style to tone, and the evals check that both styles keep the same Socratic rules.
- **Art bottleneck.** Placeholders keep the work moving, but children will not "fall in love" with placeholders. The pilot needs at least the final Frankie stills and the covers of the pilot subjects.
- **Rive splash on free exports.** A file exported from a free Rive account plays a Rive splash before the first frame. The app does not hide it; removing it needs a paid workspace (open question 10).
- **Rive's native code** removes Expo Go from the workflow and adds app size. The stills (X01-R19) keep every screen working if the runtime is missing, fails, or is turned off for a platform.
- **Approximate lip movement can look off** when the voice runs faster or slower than the estimate. The mouth only moves while the voice is audible, and it rests at every pause and at the end. Exact sync is out of scope.
- **WebP inside the `.riv`.** The file stores its large images as WebP. Task 6b checks that they render on iOS, Android and web; if one platform fails, the file is exported again with PNG images, within the 1.5 MB budget.
