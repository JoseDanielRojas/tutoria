// Frankie TutorIA design tokens, theme v2 (X01-R02) with the night theme (2026-12-15). Source: specs/features/X01-frankie-brand/design.md
// and docs/brand/frankie-brand-spec.md. Values marked "derived" are not in the brand spec; they
// were tuned until src/theme/contrast.test.ts passed.
// CommonJS so tailwind.config.js can require it; typed through tokens.d.ts.
const colors = {
  ground: '#040714',
  'surface-1': '#1a1d2b', // derived
  'surface-2': '#242838', // derived
  'surface-3': '#30354a', // derived
  line: '#3b4157', // derived
  stage: '#02030a',
  text: '#f9f9f9',
  'text-2': '#c4c8d6',
  'text-3': '#9aa1b5', // derived: AA on surface-1 and surface-2
  // The single primary action per view (One Primary Rule).
  primary: '#6254e8',
  'primary-press': '#5244d6', // derived
  'on-primary': '#ffffff',
  // Night cyan: focus rings, the selected or current item, checked boxes. Never a fill for text.
  focus: '#4cc9f0',
  'on-focus': '#04202b', // derived
  // Mint: progress fills and mastered, always paired with a check and a word.
  progress: '#38d9b5',
  'on-progress': '#0b2a23', // derived
  // Yellow: celebrations of mastery and effort only.
  reward: '#ffca68',
  'on-reward': '#2a1d00', // derived
  // «A reforzar», always with the word.
  reinforce: '#ff8a5c',
  'on-reinforce': '#2a0f04',
  // Guardian-side destructive confirmations and form errors only.
  danger: '#ff8291',
};

/**
 * Text/background pairs the theme promises (X01-AC01). `min` is the WCAG AA ratio: 4.5 for text,
 * 3 for large text and UI parts. Add a pair here before using a new text color on a surface.
 */
const contrastPairs = [
  ...['ground', 'surface-1', 'surface-2', 'surface-3'].flatMap((bg) => [
    { fg: 'text', bg, min: 4.5 },
    { fg: 'text-2', bg, min: 4.5 },
  ]),
  { fg: 'text-3', bg: 'ground', min: 4.5 },
  { fg: 'text-3', bg: 'surface-1', min: 4.5 },
  { fg: 'text-3', bg: 'surface-2', min: 4.5 },
  { fg: 'on-primary', bg: 'primary', min: 4.5 },
  { fg: 'on-primary', bg: 'primary-press', min: 4.5 },
  { fg: 'on-focus', bg: 'focus', min: 4.5 },
  { fg: 'on-progress', bg: 'progress', min: 4.5 },
  { fg: 'on-reward', bg: 'reward', min: 4.5 },
  { fg: 'on-reinforce', bg: 'reinforce', min: 4.5 },
  { fg: 'danger', bg: 'ground', min: 4.5 },
  { fg: 'danger', bg: 'surface-1', min: 4.5 },
  { fg: 'danger', bg: 'surface-2', min: 4.5 },
  { fg: 'focus', bg: 'ground', min: 3 },
  { fg: 'focus', bg: 'surface-1', min: 3 },
  { fg: 'focus', bg: 'surface-2', min: 3 },
  { fg: 'focus', bg: 'surface-3', min: 3 },
  { fg: 'primary', bg: 'ground', min: 3 },
];

// Accent strokes only: the hero and the line under the brand lockup. The logo letters use flat
// colors (X01-R01); never text or controls (X01-R02).
const brandGradient = {
  angle: 100,
  stops: [
    { color: '#6254e8', at: 0 },
    { color: '#6254e8', at: 0.55 },
    { color: '#338bcb', at: 0.8 },
    { color: '#38d9b5', at: 1 },
  ],
};

// The interim brand lockup (X01-R01) until the final SVG logotype (design deliverable D1), after
// the typographic concept: FRANKIE in the brand violet, TUTOR in `text`, "IA" in mint.
// Logo only, like `brandGradient`.
const brandLockup = {
  frankie: colors.primary,
  tutor: colors.text,
  ia: colors.progress,
};

// Subject hues: cover art only (Art-Only Subject Color Rule). Not exposed as Tailwind colors on purpose.
const subjectArt = {
  math: { base: '#ff6b4a', deep: '#3a1710' },
  spanish: { base: '#4da3ff', deep: '#0f2440' },
  social: { base: '#ffc145', deep: '#3a2a08' },
  science: { base: '#3ddc97', deep: '#0b3324' },
  english: { base: '#b07cff', deep: '#24133d' },
};

// Plus Jakarta Sans for UI and reading text; Barlow Condensed 800 only for cinematic titles (hero,
// cover titles), the one place where capitals are allowed (X01-R03).
const fontFamily = {
  sans: 'PlusJakartaSans_400Regular',
  'sans-medium': 'PlusJakartaSans_500Medium',
  'sans-semibold': 'PlusJakartaSans_600SemiBold',
  'sans-bold': 'PlusJakartaSans_700Bold',
  // Titles, rows and actions.
  display: 'PlusJakartaSans_800ExtraBold',
  cinematic: 'BarlowCondensed_800ExtraBold',
};

const spacing = { s1: 4, s2: 8, s3: 12, s4: 16, s5: 24, s6: 32, s7: 48 };
const radius = { card: 12, control: 10, pill: 999 };
const breakpoints = { tablet: 768, desktop: 1200 };
const tap = { ios: 44, android: 48 };

module.exports = {
  colors,
  contrastPairs,
  brandGradient,
  brandLockup,
  subjectArt,
  fontFamily,
  spacing,
  radius,
  breakpoints,
  tap,
};
