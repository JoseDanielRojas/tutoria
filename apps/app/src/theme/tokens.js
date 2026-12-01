// TutorIA design tokens. Source of truth: DESIGN.md ("Catalog Wall") and docs/design/mocks/tokens.css.
// CommonJS so tailwind.config.js can require it; typed through tokens.d.ts.
const colors = {
  ground: '#0d1020',
  'surface-1': '#151a2e',
  'surface-2': '#1e2440',
  'surface-3': '#283057',
  line: '#2c3354',
  stage: '#070914',
  text: '#f3f4f8',
  'text-2': '#a9b0c8',
  'text-3': '#7f88a6',
  accent: '#ffb21e',
  'accent-press': '#f09d00',
  'on-accent': '#1a1200',
  ok: '#3ddc97',
  'on-ok': '#06291a',
  reinforce: '#ff8a5c',
  'on-reinforce': '#2a0f04',
};

// Subject hues: cover art only (Art-Only Subject Color Rule). Not exposed as Tailwind colors on purpose.
const subjectArt = {
  math: { base: '#ff6b4a', deep: '#3a1710' },
  spanish: { base: '#4da3ff', deep: '#0f2440' },
  social: { base: '#ffc145', deep: '#3a2a08' },
  science: { base: '#3ddc97', deep: '#0b3324' },
  english: { base: '#b07cff', deep: '#24133d' },
};

const fontFamily = {
  'display-semibold': 'BarlowCondensed_600SemiBold',
  'display-bold': 'BarlowCondensed_700Bold',
  display: 'BarlowCondensed_800ExtraBold',
};

// [size, lineHeight] in px. Caption 13 is the floor.
const fontSize = {
  caption: [13, 18],
  secondary: [15, 19],
  body: [17, 26],
  lead: [20, 29],
  row: [22, 22],
  action: [26, 26],
  title: [34, 34],
  hero: [56, 53],
};

const spacing = { s1: 4, s2: 8, s3: 12, s4: 16, s5: 24, s6: 32, s7: 48 };
const radius = { tile: 14, control: 12 };
const breakpoints = { tablet: 768, desktop: 1200 };
const tap = { ios: 44, android: 48 };

module.exports = { colors, subjectArt, fontFamily, fontSize, spacing, radius, breakpoints, tap };
