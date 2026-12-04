# ADR 0001: Adopt the FRANKIE TUTORIA brand identity

- Status: Proposed (needs Jose's approval and Developer B's review)
- Date: 2026-12-02
- Deciders: Jose (product owner), Developer A (frontend), Developer B (backend, for the dependencies)
- Sources:
  - `docs/brand/frankie-brand-spec.md` (English translation of the source `frankie-brand-spec.es.md`)
  - `docs/brand/frankie-product-deck.pdf`
- Spec: `specs/features/X01-frankie-brand/`

## Context

`DESIGN.md` ("The Catalog Wall", JoseDanielRojas/tutoria#2) already describes a dark, streaming-style catalog: 2:3 covers per subject × interest, finite rows, and one fixed tutor character. The team now has a brand specification and a product deck (added 2026-12-02). They keep that catalog idea but change the identity:
- a violet/blue/mint palette with yellow rewards instead of a single amber accent;
- a capitalized logotype in violet, white and mint;
- a new type family;
- two selectable tutor styles instead of one fixed character.

The stack stays as it is: Expo, Expo Router, NativeWind, Reanimated. Nothing is rebuilt. The existing components read colors, type and radii only from `apps/app/src/theme/`, so most of the change happens through tokens.

## Decision

Adopt the brand as the visual direction of the app. It is a **redesign of the identity, not a new product**. The structure stays:
- the four-zone session (FE-SES-01);
- the student tabs (FE-NAV-03);
- the guardian tabs (FE-NAV-01);
- the pillar flow;
- the privacy and wellbeing rules.

### What changes in DESIGN.md

| DESIGN.md today | New rule | Why |
|---|---|---|
| **One Amber Rule:** amber marks focus, the primary action and "now". | **One Violet Rule:**<br>- Violet `#6254E8` (white text, 5.3:1) fills the single primary action per view.<br>- Mint `#38D9B5` marks focus, current and progress.<br>- Yellow `#FFCA68` is for occasional celebrations only. | Brand spec §3. |
| Mint means mastered. | Mint means progress, focus and mastered. Mastered always carries a check badge or the word, so it never relies on color. | Brand spec §3 ("no depender del color"). |
| Barlow Condensed for titles in sentence case, the system face for reading. | Plus Jakarta Sans (bundled) for UI and reading text, scaling with font scale (3 steps). Barlow Condensed 800 in capitals only for cinematic titles: the home hero and cover titles. | Brand spec §2. Developer A was asked to evaluate keeping Barlow for cinematic titles. |
| The display face is never set in capitals. | Capitals are allowed for the logo, the hero title and cover titles only. Never for running text, buttons or labels. | Brand spec §2 and §5, and the deck. |
| Logo: "Frankie" over "Tutor" + amber "IA". | Logo: FRANKIE TUTORIA, all capitals: FRANKIE in violet, TUTORIA centered under it in white with "IA" in mint, flat colors (typographic concept, 2026-12-03). Plus a monochrome variant and an "F" isotype readable at 24 px (white F, mint neon smile and sparks, violet neon frame), shipped as an SVG asset. | Brand spec §2. |
| One fixed teacher character. | Two presentation styles of the same tutor, **Frankie Amigable** (`friendly`) and **Frankie Dinámico** (`dynamic`):<br>- Same engine, pillars, hints, difficulty and grading.<br>- They differ only in art, animation and wording. | Brand spec §4, the deck. |
| Card radius 14 px. | 16 px for cards and covers, 12 px for controls. | Brand spec §3 and §8. |

### What stays in DESIGN.md

- The navy ground with tonal surfaces. The values move to the deep space blue of the brand art, `#05051D`, with surfaces in the same indigo hue (`#16163E`, `#1F1F4C`) (2026-12-03; the brand spec v1.0 had `#101329`, `#20243D` and `#292E4B`).
- **Never-Dim-Text.** Out-of-focus things recede by surface and art opacity, never by text opacity.
- **Lift-Not-Line.** The current item lifts 2-4 px, gets a ring (now mint) and moves up one surface step. Reduce Motion removes the lift and keeps the ring.
- **Art-Only Subject Color.**
  - Subject hues live inside cover art.
  - Subject chips and bars stay neutral, with an icon and the subject's name.
  - The deck's colored subject chips are a deliberate deviation we do not take: they make the subject readable only by color.
- Finite rails, no autoplay, no ranking, no infinite scroll, no "Mi lista".
- The fixed cover library (subject × interest). Covers are never generated per child.
- "Reinforce coral" as a calm flag, and no error red in student flows. The brand's `danger #FF8291` is for guardian-side destructive confirmations and form errors only.
- The platform-adaptive navigation chrome (PRODUCT.md): iOS tab bar, Material bar, and the web rail.

## Decisions taken in this PR

Developer A proposed these on 2026-12-02. Jose confirms or corrects them in review.

1. **Color roles:** as in the table above.
2. **Typography:** Plus Jakarta Sans for UI and reading, Barlow Condensed for cinematic titles only. The brand lists the final typeface as pending, so this is the interim choice.
3. **Subject color stays in the art.** See above.
4. **Navigation:**
   - The student tabs stay "Hoy · Materias · Plan · Logros" (FE-NAV-03).
   - The brand's "Inicio / Explorar / Frankie / Mi avance" is not adopted.
   - The desktop rail stays.
   - Frankie's presence lives in the home greeting and the session, not in a tab.
5. **Guardian progress:**
   - No single "dominio general" percentage, unlike the deck's 78 % donut.
   - Coverage bars (seen / assessed / mastered) and per-objective estimates, each labeled "estimado" with its evidence count and a "poca evidencia" state.
   - Reason: a global percentage reads as a grade, and the brand itself asks for uncertainty to be shown (§7).
6. **Tutor style choice:**
   - The student chooses it on the first entry to student mode (after the PIN) and can change it from their profile; the guardian can change it in Ajustes.
   - The guardian's add-student form (M01) does not change.
   - The student's own avatar (`students.avatar`, 12 ids) is a different thing and stays.
7. **Narrative titles:** v1 uses a deterministic i18n template: topic title plus the interest kicker ("Fracciones · con fútbol"). AI-written narrative titles ("El campeonato de las fracciones") are a later, separately specified feature.
8. **Video and image generation** are out of scope and need their own spec.

## Open decisions (Jose)

- **Product name in running text.**
  - "Frankie TutorIA" is the current decision: M01-R16, PRODUCT.md, already in the M01 copy.
  - "Frankie Tutoría" is what the brand spec asks for.
  - The logo is capitals either way.
- **Commercial names of the two styles.** "Frankie Amigable" and "Frankie Dinámico" are used until they are confirmed.
- **Final typeface** (Plus Jakarta Sans vs Nunito Sans) and the slogan.
- **Optional light theme for the guardian panel.** Proposed for later.

## Consequences

- **`apps/app/src/theme/`:**
  - gets semantic color roles (`primary`, `focus`, `progress`, `reward`, `reinforce`, `danger`), level themes (`primary` / `secondary` / `advanced`), motion tokens and the new font;
  - existing components switch from `accent` to the semantic roles in one mechanical PR.

  The M01 PRs (#20-#25) are not rebased; they pick up the change through tokens.
- **New dependencies:** `react-native-svg` (logo, gradient) and `@expo-google-fonts/plus-jakarta-sans`. `expo-linear-gradient` too, if the cover scrims need it.
- **DESIGN.md:**
  - now carries a banner listing the superseded rules;
  - is rewritten from the built world once the theme and catalog components exist (task X01-9), so it describes what ships rather than an intention;
  - `.impeccable/design.json` is regenerated at the same time.
- **Backend coordination.** It needs four things, listed in `specs/features/X01-frankie-brand/design.md`:
  - persisting the tutor style;
  - a style block in the tutor prompt, with evals;
  - recommendation reason codes on study tasks;
  - an endpoint for the student's last open session (the cover key is derived on the client in v1).

  None of them changes `packages/contracts`, the engine or the database without Developer B.
- **Art is needed from an illustrator or designer:**
  - the final logotype and isotype;
  - the two Frankie styles with 8 states each;
  - the cover library (5 subjects × 12 interests, 2:3) plus 16:9 hero crops.

  Until then the app uses clearly labeled placeholders. The deck images are concept renders, not production assets.
