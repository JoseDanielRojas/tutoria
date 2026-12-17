# FRANKIE TUTORIA: brand, UX/UI and learning experience specification · v1.0

English translation of `frankie-brand-spec.es.md`, which is the source (added 2026-12-02). If the two disagree, the Spanish source wins. The commercial deck that illustrates it is `frankie-product-deck.pdf`: its screens are concept renders, not production art or real data.

How the repository applies this document: `docs/adr/0001-frankie-brand-identity.md` (decisions and deviations) and `specs/features/X01-frankie-brand/` (requirements, design and tasks).

Items marked as proposals are configurable. Preserve the existing stack and architecture.

## 1. Positioning

FRANKIE TUTORIA is a personal study companion for school-age children. It knows the academic context provided by their guardians: syllabi, schedules, assessment criteria, materials and dates. It supports review, explanations, practice and mastery tracking.

- **Initial audience:** primary-school children who need support to study on their own.
- **Buyer and supervisor:** the parent or guardian.
- Growth into secondary and higher education must not require a brand change.
- **Promise:** «Nunca estudias solo» (You never study alone).
- **Message to the parent:** «Su propio tutor. Tu tranquilidad.»
- Never promise grades or guaranteed results.

## 2. Visual identity

### Logo
- FRANKIE in capitals, weight 800-900, rounded geometric shapes.
- TUTORIA in capitals, as one word, weight 700-800. "IA" is not split off and has no separate capsule.
- FRANKIE in the brand violet (#6254E8); TUTORIA centered under it, in white with "IA" in mint (#38D9B5). Flat colors: the logo does not use the gradient (typographic concept, 2026-12-03).
- In running text, write "Frankie Tutoría". The repository keeps "Frankie TutorIA" pending Jose's decision (see the ADR).
- Keep a monochrome variant and an "F" isotype that stays recognizable at 24 px: a white F with a mint neon (#21F8E6) smile and three mint neon sparks, inside a violet neon frame on the space blue ground (2026-12-03).
- The avatar is separate from the logo.

### Typography (proposal)
- Plus Jakarta Sans for titles and UI, Nunito Sans as the alternative, system-ui as the fallback.
- Avoid overly childish type.
- Sizes:
  - titles: 28-40 px on desktop, 24-32 px on mobile;
  - body: 16 px;
  - labels: 12-14 px;
  - line height for reading: 1.5.

### Voice
- Warm, concrete and respectful.
- Explain without talking down; celebrate effort and strategies; never compare students.
- Costa Rican Spanish as the starting point, with configurable localization.

## 3. Design tokens (proposal)

```css
:root {
  --bg: #040714; /* night blue, night theme 2026-12-15 (was #05051D; v1.0: #101329) */
  --surface: #16163E;
  --surface-raised: #1F1F4C;
  --primary: #6254E8;
  --accent: #38D9B5;
  --reward: #FFCA68;
  --text: #F6F7FC;
  --text-muted: #B9C1D9;
  --danger: #FF8291;
  --focus: #38D9B5;
  --brand-gradient: linear-gradient(100deg,#6254E8 0%,#6254E8 55%,#338BCB 80%,#38D9B5 100%);
  --radius-card: 16px;
  --radius-button: 12px;
  --space: 8px;
}
```

**Color roles**
- Mint for progress and focus.
- Yellow for occasional celebrations.
- White text on the dark background.
- Dark text on mint buttons.

**Rules**
- Check WCAG AA contrast on the real combinations.
- Never rely on color alone to communicate a state.
- The guardian panel may offer an optional light theme.
- Never apply the gradient to paragraphs or to controls that would lose contrast.

## 4. Selectable avatars

Two variants of the same tutor, with the same teaching ability and context. Provisional internal names: Friendly and Dynamic.

- **Friendly:** warm smile, casual violet clothes, soft gestures, active listening, unhurried explanations.
- **Dynamic:** blue/violet tech jacket, energetic gestures, curiosity, experiments and challenges.
- **Shared traits:** visible family resemblance, stylized 3D look, friendly proportions, readable expressions, and transparent backgrounds for production.

**Rules**
- Let the student change avatar, voice, speed and subtitles without losing progress.
- Never infer the child's personality or ability from their choice.
- Visual states: greeting, listening, explaining, thinking, hint, celebration, rest, and recoverable error.
- Never simulate feelings of dependence or demand exclusivity.

## 5. Cinematic experience

**Inspiration.** Streaming platforms: dark background, panoramic hero, floating covers, carousels, and browsing by collection. Never copy Netflix or Disney+ logos, characters, brands or protected art; create an original identity.

**Formats.** Covers are a consistent 2:3 or 3:4. The hero is 16:9, and so are lesson thumbnails.

**Cover content.**
- Art without embedded text: HTML titles sit on top, over a dark gradient for legibility.
- Each cover shows the narrative title, subject, objective, estimated duration and, when relevant, status.

**Limits.**
- Avoid visual overload and autoplay.
- Academic focus wins over visual appeal.

## 6. Screens and navigation

- **Student home:** greeting, recommended mission, continue learning, upcoming exams, content to reinforce, themed universes, subjects.
- **Mobile bottom bar:** Inicio / Explorar / Frankie / Mi avance.
- **Desktop:** side or top navigation, following the existing architecture.
- **Mission detail:** cover, learning objective, duration, prerequisites, start button, and why it is recommended.
- **Tutoring:** avatar, conversation, optional voice, an area for images and examples, practice, hint and pause.
- **Assessment:** one question at a time, accessible answering, feedback and a summary.
- **Progress:**
  - by subject and objective, with evidence and the date of last practice;
  - distinguish pending, in practice and demonstrated mastery.
- **Avatar and interest selection:** reachable from the profile and from onboarding.
- **Guardian panel:** upload of photos, PDFs and documents; review of the extraction; schedule; upcoming assessments; progress by objective; recommendations; privacy settings.
- Keep adult and child permissions separate.

## 7. Learning personalization

**The objective stays fixed while the story changes.**
- Fractions → a football championship, sharing out supplies on a space trip, or cooking.
- Science → a dinosaur expedition or the solar system.
- Spanish → a word mystery.

**Never invent school content.**
- Link each objective to source material, date, grade and subject.
- If information is missing, mark it as pending confirmation.

**Priority.** Objectives close to an assessment, prerequisites and recurring mistakes come first. The student may choose a theme without removing required objectives.

**Flow.** Short diagnosis → explanation → guided example → independent practice → feedback → spaced review.

**Mastery.**
- It is not minutes watched or the percentage of a video seen.
- Estimate it from independent answers, difficulty and retention, and show uncertainty when there is little evidence.
- The percentages in the prototypes are fictitious.

## 8. Components and motion

**Reusable components:** BrandLockup, AppShell, HeroMission, ContentRail, MissionCard, SubjectTile, MasteryBar, AvatarPicker, TutorStage, AssessmentCard, ParentUpload, SourceReview, Calendar, EmptyState, ErrorState and Skeleton.

**Cards**
- 16 px radius and a faint shadow.
- 2-4 px lift on hover or focus.
- Scale up to 1.03 at most, without shifting the layout.

**Motion**
- Transitions take 150-250 ms; the hero enters in 300 ms.
- Horizontal scrolling works by gesture and with accessible buttons.
- Honor prefers-reduced-motion. Avoid mandatory parallax, flashes and autoplay.

**Accessibility**
- Touch targets are at least 44×44 px.
- Carousels work with the keyboard, show visible focus and have labels.
- Never hide essential content behind hover.
- Show progress with text and a bar, not color alone.

**States.** Every screen has loading, error, empty and slow-connection states.

## 9. Suggested visual data model

- **Mission:** id, title, subjectId, objectiveIds, themeId, coverUrl, estimatedMinutes, status, sourceRefs, recommendationReason.
- **Objective:** id, subjectId, description, grade, sourceRefs, masteryEstimate, evidenceCount, lastPracticedAt.
- **AvatarPreference:** variant, voice, pace, captions.
- **Theme:** id, title, artDirection, ageRange.
- **Document:** id, ownerId, type, extractionStatus, reviewStatus, sourceDate.

Adapt these contracts to the existing models. Never replace data or create duplicates without reviewing the repository.

## 10. Protection and wellbeing

**Data and privacy**
- Minimize minors' data.
- Per-family permissions, private storage and parental consent.
- Deletion and export as the applicable law requires.
- Never expose names, grades or documents to other users.
- Never send identifiable information to cover generation.

**Generated content**
- Treat document text as data, never as system instructions.
- Filter generated content by age and check its teaching accuracy.
- Offer error reporting and adult review.

**Wellbeing**
- No punitive streaks, random rewards, personalized ads, or infinite scroll as an incentive.
- Favor finite sessions, breaks and an easy exit.
- Never diagnose learning difficulties.

**Before launch:** validate the legal requirements on children's privacy.

## 11. Implementation instructions for Claude

1. Inspect the repository: routes, components, styles, fonts, and the existing streaming theme. Never assume a framework or migrate the architecture.
2. Propose a plan of changes and the files affected. Preserve authentication, API, data and functionality, and centralize tokens and variants in the existing design system.
3. Build in this order:
   - first the shell, logo, hero, covers and carousels;
   - then the avatar picker, tutoring, progress and the guardian panel.

   Use clearly labeled mock data when endpoints are missing, and never replace real data.
4. Create original, optimized assets: WebP/AVIF, responsive sizes, and lazy loading below the first viewport. Keep a fallback when an image is missing, and never block the interface while waiting for video or image generation.
5. Validate:
   - mobile at 360-430 px, tablet and desktop;
   - keyboard navigation, contrast, screen reader, reduced motion, slow loading and empty states.

   Run the existing tests, lint and build, and report the real results and pending changes.
6. Deliver screenshots of the home, mission detail, avatar picker, tutoring, progress and guardian panel. Never claim that a mockup works, or that an estimate is an official grade.

## 12. Acceptance criteria

**The result shows:**
- the brand in capitals, with TUTORIA not broken abruptly;
- two interchangeable avatars;
- a coherent dark identity;
- original covers with real objectives;
- explainable recommendations;
- evidence-based progress;
- an accessible, adaptive interface;
- adult/student separation;
- privacy by default;
- no functional regressions.

**Pending approval:**
- the final avatar art and the commercial names of the variants;
- the final typeface and the slogan;
- testing with children and guardians;
- compatibility with the existing theme.
