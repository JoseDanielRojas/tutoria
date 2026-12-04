---
name: Frankie TutorIA
description: An AI private tutor whose every lesson is a title on the child's own shelf.
colors:
  ground: "#0d1020"
  surface-1: "#151a2e"
  surface-2: "#1e2440"
  surface-3: "#283057"
  line: "#2c3354"
  stage: "#040418"
  text: "#f3f4f8"
  text-2: "#a9b0c8"
  text-3: "#7f88a6"
  accent: "#ffb21e"
  accent-press: "#f09d00"
  on-accent: "#1a1200"
  ok: "#3ddc97"
  on-ok: "#06291a"
  reinforce: "#ff8a5c"
  on-reinforce: "#2a0f04"
  subj-math: "#ff6b4a"
  subj-math-deep: "#3a1710"
  subj-spanish: "#4da3ff"
  subj-spanish-deep: "#0f2440"
  subj-social: "#ffc145"
  subj-social-deep: "#3a2a08"
  subj-science: "#3ddc97"
  subj-science-deep: "#0b3324"
  subj-english: "#b07cff"
  subj-english-deep: "#24133d"
typography:
  hero:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "56px"
    fontWeight: 800
    lineHeight: 0.95
  title:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "34px"
    fontWeight: 800
    lineHeight: 1
  action:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "26px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "0.02em"
  row:
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "0.01em"
  lead:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "20px"
    fontWeight: 400
    lineHeight: 1.45
  body:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.5
  secondary:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.25
  caption:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.2
rounded:
  art-sm: "8px"
  art-md: "10px"
  control: "12px"
  tile: "14px"
  featured: "20px"
  pill: "999px"
spacing:
  s1: "4px"
  s2: "8px"
  s3: "12px"
  s4: "16px"
  s5: "24px"
  s6: "32px"
  s7: "48px"
  tap: "44px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    padding: "0 32px"
    height: "60px"
  button-primary-pressed:
    backgroundColor: "{colors.accent-press}"
    textColor: "{colors.on-accent}"
  button-outline:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    typography: "{typography.secondary}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "{spacing.tap}"
  button-outline-accent:
    backgroundColor: "transparent"
    textColor: "{colors.accent}"
    typography: "{typography.secondary}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "{spacing.tap}"
  button-help:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    typography: "{typography.caption}"
    rounded: "{rounded.control}"
    height: "60px"
  answer-option:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.text}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    height: "56px"
  answer-option-selected:
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.text}"
  text-input:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "12px"
  chip:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.text}"
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    padding: "4px 10px"
  chip-interest:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
  chip-ok:
    backgroundColor: "{colors.ok}"
    textColor: "{colors.on-ok}"
  chip-reinforce:
    backgroundColor: "{colors.reinforce}"
    textColor: "{colors.on-reinforce}"
  cover-tile:
    rounded: "{rounded.tile}"
    width: "132px"
  task-tile:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.text}"
    rounded: "{rounded.tile}"
    padding: "16px"
    width: "260px"
  task-tile-next:
    backgroundColor: "{colors.surface-2}"
  pillar-tile:
    backgroundColor: "transparent"
    textColor: "{colors.text-2}"
    rounded: "{rounded.tile}"
    padding: "12px"
    width: "148px"
  pillar-tile-done:
    backgroundColor: "{colors.surface-1}"
  pillar-tile-now:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.text}"
    width: "280px"
  container-panel:
    backgroundColor: "{colors.surface-1}"
    rounded: "{rounded.tile}"
    padding: "16px"
  nav-item:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.text-2}"
    typography: "{typography.caption}"
    rounded: "{rounded.control}"
    height: "64px"
  nav-item-active:
    textColor: "{colors.text}"
---

# Design System: Frankie TutorIA

<!-- Recorded after the build from the HTML mocks in docs/design/mocks (tokens.css is the token source until apps/app/src/theme exists). Seed key 5ac53541. Mocks show the primary level, 4th grade. -->
<!-- Open items: (1) the production cover/illustration library and the real teacher avatar need an illustrator; covers.svg holds 7 synthetic placeholders and the mock avatar is a placeholder. (2) Rive vs Lottie for the animation bank and avatar is undecided. (3) Barlow Condensed must be bundled in the native build (no fallback). (4) Secondary/advanced level-theme values are derived, not yet mocked. Finish review: two rounds; six of eight material fixes resolved, "Esta semana" day strip verified, cover library partial (placeholders); amber-on-help-icons and current pillar tile layout regressions fixed after round two. -->

> **Being superseded by the FRANKIE TUTORIA brand (2026-12-02).** See `docs/adr/0001-frankie-brand-identity.md` and `specs/features/X01-frankie-brand/`.
> - **Replaced:**
>   - One Amber Rule → One Violet Rule (violet primary action, mint focus and progress, yellow rewards only);
>   - the display face rules (Plus Jakarta Sans for UI and reading; Barlow Condensed in capitals for hero and cover titles only);
>   - the wordmark (FRANKIE TUTORIA gradient lockup);
>   - "one fixed teacher character" (two selectable styles of Frankie);
>   - the token values in the front matter;
>   - 16 px card radius.
> - **Still in force:** Never-Dim-Text, Lift-Not-Line (mint ring), Art-Only Subject Color, finite rails and no autoplay, the fixed cover library, calm reinforce coral, and the platform-adaptive navigation.
>
> This file is rewritten from the built theme and components in X01 task 9. Until then, where this file and the ADR disagree, the ADR wins.

## Overview

**Creative North Star: "The Catalog Wall"**

Frankie TutorIA looks like a streaming catalog that belongs to one child. A deep navy ground holds finite rows of 2:3 poster covers. Each cover is a topic drawn as subject × the child's interest ("Fracciones · con fútbol"). One amber ring marks what has focus. The focused tile or row lifts, and everything else recedes by surface, art opacity and size, never by dimming text. Titles are set in a condensed display face in sentence case. Everything you read sits in the platform's own system UI face. The session, the student home and the guardian dashboard are the same shelf seen from different distances: the student browses it, the session opens one title, and the guardian looks at it from above.

Density is calm. Rows are finite, nothing autoplays, and there are no leaderboards. Progress is shown as mastery under covers, pillar tiles and coverage bars, never as speed or rank. Subject color belongs to the cover art. The UI chrome stays neutral navy plus amber, so the child's titles are the only saturated objects on screen. The direction rejects the grey school-platform grid of links, the chat-first column, and the hero-metric KPI dashboard.

The identity stays constant across iOS, Android and web. Navigation chrome, type rendering, targets and gestures adapt to each OS (platform: adaptive).

**Key Characteristics:**
- Deep navy ground with three tonal surface steps. Depth comes from surface plus lift, not borders.
- 2:3 lettered poster covers (subject × interest) as the identity of every topic, used everywhere a topic appears.
- One amber accent for focus, the primary action and "now" markers.
- Barlow Condensed 700-800 for titles, numerals and big answer controls, in sentence case. System UI for all running text.
- States are carried by shape or pattern as well as tone: check badge, outline vs fill, solid/hatched/outline bars.
- Finite rows, horizontal rails with snap, no autoplay, no ranking.

## Colors

A dark, nearly monochrome navy chrome with a single warm amber. Saturated color appears only in cover art and in two paired state colors.

### Primary
- **Marquee Amber** (accent): the one accent. It marks the keyboard/focus ring, the primary action (Continuar, Enviar), the current pillar tile's ring and numeral, the "today" marker, goal and step progress fills, the interest chip, and the active nav icon. Text on it is always On-Amber Ink (on-accent), never white.
- **Pressed Amber** (accent-press): the pressed or hover state of amber fills only.

### Secondary (state pair; never color alone)
- **Mastered Mint** (ok): done and mastered states (Hecho/Dominado chips, completed pillar badge and numeral, done step segments). It always comes with a check badge or the word.
- **Reinforce Coral** (reinforce): "A reforzar" only. It always comes with the word. It is a calm flag, never an error red.

### Tertiary (cover art only)
- **Math Vermilion** (subj-math), **Spanish Sky** (subj-spanish), **Social Marigold** (subj-social), **Science Mint** (subj-science), **English Violet** (subj-english). Each has a `-deep` partner for dark areas of the art. These colors live inside cover art and illustration. They never color buttons, nav, chips, bars or text.

### Neutral
- **Night Ground** (ground): the app background. It is also the ink color on covers and the fill of text inputs, which sit one step below their panel.
- **Shelf Navy** (surface-1): panels, nav rail/bar, the topic bar, the answer dock, the whiteboard, task and alert tiles.
- **Raised Navy** (surface-2): the lifted or focused tile, answer options, chips, hover fill.
- **Track Navy** (surface-3): progress tracks, the selected answer option, the selected segment of a segmented switch, disabled fills.
- **Rule** (line): 2px outlines on pending tiles, outline buttons and inputs, and 1px row dividers in tables.
- **Stage Black** (stage): the explanation player's stage and subtitle plate only. It makes the player read as a screen inside the shelf.
- **Paper White** (text): primary text, and the solid "mastered" fill in coverage bars.
- **Fog** (text-2): secondary text, metadata, and inactive nav labels. It is a real colour, not a dimmed white.
- **Dusk** (text-3): placeholders, inactive day markers, and the outline segment in coverage bars. Use it only on Night Ground or Shelf Navy.

### Named Rules
**The Art-Only Subject Color Rule.** Subject hues appear inside cover art and illustration only. UI chrome is navy plus amber. If a button, chip, bar or label takes a subject hue, the rule is broken.

**The One Amber Rule.** Amber means "here, now, or go": focus, the primary action, the current item. Each view has at most one amber-filled primary action. Amber is never used for decoration, borders at rest, or help icons.

**The Never-Dim-Text Rule.** Out-of-focus things recede through surface step, size and art opacity (0.55 on art and surfaces only). Text is never reduced in opacity. Secondary text uses the Fog token, which meets AA.

## Typography

**Display Font:** Barlow Condensed 600/700/800 (fallback Arial Narrow, sans-serif). It must be bundled in the native build, with no system fallback in production.
**Body Font:** the platform UI face: SF Pro on iOS, Roboto on Android, system-ui on web.

**Character:** A tall, condensed poster face for titles and numerals over the OS's own reading face. The titles feel like a catalog, and the reading feels native to the device.

### Hierarchy
- **Hero** (800, 56px, 0.95): the featured cover title on the student home. Only one per view.
- **Title** (800, 34px, 1): the screen title (Hola, Sofía; topic name in the session bar). It drops to 24-30px on phone.
- **Action** (800, 26px, 1, 0.02-0.03em): big touch answers (Sí/No) and the primary Continuar button. Display numerals in pillar tiles (30px) and the exam countdown (48px) use the same face.
- **Row** (700, 22px, 1): row headings ("Para hoy", "Matemáticas", "Pizarra"). Task and alert titles use the display face at 22-26px.
- **Lead** (400, 20px, 1.45): the current tutor question in the conversation, so the whole question reads at a glance. It drops to Body on phone.
- **Body** (400, 17px, 1.5): conversation, descriptions. Max 62ch for messages and 46ch for featured blurbs.
- **Secondary** (600, 15px, 1.25): tile names, buttons, nav-adjacent labels.
- **Caption** (600-700, 13px): metadata, chips, nav labels, row counts (tabular numerals). This is the floor. Nothing smaller ships except the 12px phone nav label on the 6-destination guardian bar.

### Named Rules
**The Sentence-Case Poster Rule.** The display face is set in sentence case at 700-800 for titles, numerals and large answer controls. It is never used in all caps and never for running text.

**The Native Reading Rule.** Anything read as a sentence uses the platform UI face and scales with Dynamic Type or the font-scale setting (3 steps). Display sizes scale with it too.

## Layout

**Spatial model.** Pages are a vertical stack of finite rows. Each row has a heading line (display title left, caption count right) and a horizontal rail with scroll-snap and a 12px gap. Rail side padding is 24px on tablet/desktop and 16px on phone. Sections are separated by 24-32px. Spacing follows the 4px-based scale s1-s7 (4, 8, 12, 16, 24, 32, 48).

**Breakpoints.** Phone < 768, tablet 768-1199, desktop ≥ 1200. The guardian content column caps at 1200px.

**Navigation.**
- **Tablet/desktop:** an 88px left rail on Shelf Navy, with the wordmark on top: "Frankie" in the display face, with "Tutor" plus amber "IA" below it.
- **Phone:** a bottom tab bar (iOS tab bar / Material navigation bar) with safe-area inset.
- **Students** have 4 destinations: Hoy, Materias, Plan, Logros.
- **Guardians** have 6: Inicio, Calendario, Material, Plan, Reportes, Ajustes. Ajustes sits at the foot of the rail and leaves the bottom bar on phone, since iOS allows at most 5 tabs.
- Honor system Back and edge-swipe.

**Tutoring session.**
- The four zones are always present:
  - topic bar
  - pillar row
  - the main area: conversation plus whiteboard, split about 45/55 (40/60 while the player runs) on tablet/desktop
  - the answer and help dock
- On phone they stack in order: compact bar, pillar strip (the current tile open, others as 48px numbered stubs), collapsible whiteboard or player, scrolling conversation, and the dock at the bottom with safe-area padding.

**Targets.** Minimum 44pt on iOS and 48dp on Android. Help buttons are 56-60px tall, answer options 52-56px, and the primary CTA 60px.

### Level themes (FE-NAV-04)
- **Primary (built; these mocks):**
  - the ramp above
  - read-aloud ("Repetir en voz alta") prominent in the help dock
  - large answer targets, illustrated covers on every topic
  - subtitles on by default from grade 3, off in grades 1-2
- **Secondary and advanced (derived rule, not yet built in a mock):**
  - Same identity: ground, surfaces, amber, covers, display face and rules are unchanged.
  - Denser layout: each text role steps down the existing ramp, never below 13px caption. Rail and tile spacing tighten one step on the s-scale.
  - Less illustration: covers stay as identity, with fewer supporting illustrations.
  - Tap-target minimums do not change.
  - Confirm these values in a mock before treating them as normative.

## Elevation & Depth

The system is a hybrid. At rest, depth comes from tonal surfaces (ground → surface-1 → surface-2 → surface-3). Shadows are used only on objects with physical presence (covers and the lifted tile) and on edge-docked chrome. Focus is shown by lift: the focused or current tile translates up 4px, gains the amber ring, and moves up one surface step.

### Shadow Vocabulary
- **Cover drop** (`box-shadow: 0 10px 24px rgb(0 0 0 / 0.45)`): every 2:3 cover in a rail. The featured cover uses the deeper `0 20px 40px rgb(0 0 0 / 0.55)` with a -2deg tilt.
- **Lifted focus** (`box-shadow: 0 0 0 3px #ffb21e, 0 16px 32px rgb(0 0 0 / 0.45)`): the current pillar tile. Plain `0 0 0 3px` amber marks the next task tile and the selected answer.
- **Docked edge** (`box-shadow: 0 -10px 24px rgb(0 0 0 / 0.4)` to `0 -12px 24px`): the phone bottom bar and answer dock.
- **Primary glow** (`box-shadow: 0 10px 24px rgb(255 178 30 / 0.25)`): the Continuar button only.

### Named Rules
**The Lift-Not-Line Rule.** The current item is shown by lift: +1 surface step, a 3px amber ring and a 4px rise. It is never shown by a thicker border or a coloured background. With Reduce Motion the rise and the open animation are removed, and the ring and surface step remain.

## Shapes

Softly rounded rectangles throughout, with the 2:3 poster as the master silhouette.

- **Tiles, covers and panels** use 14px.
- **Controls** (buttons, inputs, answer options) use 12px.
- **Small cover thumbnails** use 8-10px, and the featured panel uses 20px.
- **Fully rounded pills** are used for chips, outline buttons, segmented switches and day dots.
- **Student chat bubbles** use 18px with a 4px tail corner.
- **Pending states** are 2px inset outlines (Rule). **Done states** are filled surfaces with a round check badge. **Current states** are lifted with an amber ring.

Coverage bars encode three states by pattern:
- solid Paper White for mastered
- 135° hatch for assessed
- outline-only for seen

## Components

### Buttons
- **Primary (Continuar, Enviar):**
  - Marquee Amber fill with On-Amber Ink.
  - 12px radius and 60px height. The label is in the display face, 800, 26px, with an inline SVG arrow.
  - Pressed or hover uses Pressed Amber.
  - Full-width on phone. One per view.
- **Outline (Subir material):** transparent with a 2px Rule border, pill shape, 44px tall. On phone it collapses to a 44px icon-only circle with a label for screen readers.
- **Outline accent (Hacer simulacro):** transparent with a 2px amber border and amber text, 12px radius. This is the secondary action beside a time-critical item.
- **Text link (Ver la conversación, Ver el plan):** amber bold text on a 44px hit area.
- **Focus:** a 3px amber outline with 3px offset on every focusable element.

### Help dock
- Four equal buttons: No entendí, Dame una pista, Otro ejemplo, Repetir en voz alta.
- Each is a 22px line icon in Fog above a 13px label, on a transparent ground, at least 60px tall (56px on phone). Hover uses Raised Navy.
- They are always visible in the session and are never tinted amber.

### Answer controls
- **Options (Sí/No):** Raised Navy tiles 56px tall, with display-face labels.
- **Selected option:** Track Navy plus a 3px amber ring and a 2px rise, marked with `aria-pressed`.
- **Text field:** Night Ground fill, 2px Rule border, 12px radius and amber caret. On focus the border becomes amber.
- **Mic and Send:** 52px squares beside the field. Send is amber and turns Track Navy/Dusk when disabled.
- Every drag interaction has a button alternative.

### Chips
- **Neutral chip:** Raised Navy pill, caption 600.
- **Interest chip** ("con fútbol"): amber fill with On-Amber Ink and an optional 16px line icon. It names the child's interest.
- **Ok / Reinforce chips:** state fills with dark ink, always with a word ("Hecho", "Dominado", "A reforzar").

### Cards / Containers
- **Cover tile:** a 132px wide 2:3 lettered cover with a 14px radius and cover drop shadow. Below it are a 4px mastery track (Track Navy, Paper White fill) and a state chip. It lifts 4px on hover or focus. On hover, other rows' art drops to 0.55 opacity.
- **Task tile:**
  - 260px wide (220px on phone), Shelf Navy, 16px padding, with a display-face title.
  - Done: transparent with a 2px Rule outline and Fog title.
  - Next: Raised Navy with an amber ring.
- **Alert tile (guardian):** 360px, a 72px cover on the left, then the display title, a state chip, a Fog blurb and an amber text link.
- **Panels** (dock, whiteboard, coverage, week): Shelf Navy, 14px radius, 12-16px padding, no border.

### Navigation
- The rail or bottom bar sits on Shelf Navy.
- Items are a 24-26px line icon over a 13px label (12px on the guardian phone bar). Inactive items are Fog.
- The active item has a Paper White label and an amber icon, marked with `aria-current="page"`.
- There is no pill or background on the active item.

### Pillar row (signature)
- The session's progress through the fixed pillar cycle is shown as a rail of tiles.
- Each tile has a display numeral (30px) and a name.
- **Pending:** an outline tile.
- **Done:** a Shelf Navy fill, mint numeral and mint check badge.
- **Current:** opens to 280px, lifts with an amber ring, and shows its amber numeral, step text and an amber step track.
- On phone the other tiles become 48px numbered stubs and the current tile fills the rest of the row.

### Explanation player (signature)
- During the explain or re-explain step only, the whiteboard zone becomes a player.
- **Stage:** Stage Black, 16:10.
- **Avatar:** Frankie, the single fixed teacher character (illustrated, not photoreal), at the lower left.
- **Animation:** chosen by the tutor from the curated bank, on the right.
- **Subtitles:** Paper White on a 0.88 Stage Black plate in the Lead size (26px in full screen, 15px on phone). They are on by default from grade 3, off in grades 1-2, and toggled by a CC button whose state persists.
- **Controls:** on Shelf Navy, all 44px: play/pause, replay, a progress track with an amber fill and tabular time, CC, and full screen.
- **Full screen** shows a visible "Salir" pill and honors Back/Escape.
- **Conversation entries:** each explanation appears in the conversation as a replayable entry (Repetir, Ver texto). The current one has an inset amber outline.
- **Restrictions:**
  - The avatar never appears during assessments or verification questions.
  - The player never autoplays a next explanation.
  - With Reduce Motion it shows the final key frame with captions, and the avatar is still.

### Coverage bars (guardian)
- Each bar is 14px with a 7px radius on a Track Navy track. Segments are solid for mastered, hatched for assessed and outlined for seen.
- Every bar has an `aria-label` sentence ("12 objetivos: 4 dominados…").
- A visible legend repeats the patterns.

## Do's and Don'ts

### Do:
- **Do** give every topic its 2:3 subject × interest cover from the fixed illustration library, wherever the topic appears (rails, session bar, alerts, exam row, achievements). Never generate a cover per child.
- **Do** carry every state with a shape or word as well as tone: check badge, outline vs fill, solid/hatched/outline bars, chip text.
- **Do** mark the current item with lift: +1 surface step, a 3px amber ring and a 4px rise.
- **Do** keep subject hues inside cover art. Use navy plus amber for all chrome.
- **Do** set titles and numerals in Barlow Condensed 700-800, sentence case. Set all running text in the platform UI face, scaling with Dynamic Type or font scale.
- **Do** keep tap targets at least 44pt (iOS) or 48dp (Android), and give every icon-only control an accessible label.
- **Do** address students with "tú" and guardians with "usted".
- **Do** honor Reduce Motion: remove lift, open and loop animations, and keep state visible.

### Don't:
- **Don't** dim text with opacity to show "out of focus". Recede by surface, size and art opacity only.
- **Don't** put a subject color on a button, chip, nav item, bar or label.
- **Don't** use amber for decoration, resting borders or help icons, and don't show two amber-filled primary actions in one view.
- **Don't** build endless rows, autoplay the next item, or rank students (no leaderboards, no speed rewards).
- **Don't** show the teacher avatar during assessments or verification questions.
- **Don't** set the display face in all caps or use it for paragraphs. Don't ship a system display fallback in the native build.
