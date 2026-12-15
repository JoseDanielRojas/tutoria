const path = require('path');
const t = require('./src/theme/tokens');
const l = require('./src/theme/levels');

const plugin = require('tailwindcss/plugin');

const px = (n) => `${n}px`;
const mapPx = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, px(v)]));

// Tap targets (X01-R16, M03-R19): `min-h-tap` / `min-w-tap` are 44 pt, and 48 dp on Android.
// The Android size sits in the same media query as NativeWind's `android:` variant; browsers never
// match it, so web keeps 44 px. `platformSelect` from nativewind/theme is not used: on web it
// compiles to an empty rule.
const ANDROID = '@media (display-mode: android)';
const tapTargets = plugin(({ addUtilities }) => {
  addUtilities({
    '.min-h-tap': { minHeight: px(t.tap.ios), [ANDROID]: { minHeight: px(t.tap.android) } },
    '.min-w-tap': { minWidth: px(t.tap.ios), [ANDROID]: { minWidth: px(t.tap.android) } },
  });
});

/** @type {import('tailwindcss').Config} */
module.exports = {
  // Absolute: the dev server may run from the monorepo root.
  // Forward slashes: glob patterns treat Windows backslashes as escapes.
  content: [path.join(__dirname, 'src/**/*.{js,jsx,ts,tsx}').replace(/\\/g, '/')],
  presets: [require('nativewind/preset')],
  // The app is dark-only (DESIGN.md); Expo sets the scheme from app.json, so NativeWind must not read it from the media query.
  darkMode: 'class',
  theme: {
    // Only the theme's semantic roles exist: no stray Tailwind palette (X01-R02, Art-Only Subject Color).
    colors: { transparent: 'transparent', ...t.colors },
    screens: { tablet: px(t.breakpoints.tablet), desktop: px(t.breakpoints.desktop) },
    extend: {
      fontFamily: Object.fromEntries(Object.entries(t.fontFamily).map(([k, v]) => [k, [v]])),
      // Sizes come from CSS variables set by the level theme (X01-R04, LevelThemeProvider);
      // src/global.css holds the primary-level defaults.
      fontSize: Object.fromEntries(
        l.TEXT_ROLES.map((role) => [
          role,
          [`var(${l.sizeVar(role)})`, { lineHeight: `var(${l.lineVar(role)})` }],
        ]),
      ),
      spacing: mapPx(t.spacing),
      borderRadius: mapPx(t.radius),
    },
  },
  plugins: [tapTargets],
};
