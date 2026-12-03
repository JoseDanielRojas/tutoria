const path = require('path');
const t = require('./src/theme/tokens');
const l = require('./src/theme/levels');

const px = (n) => `${n}px`;
const mapPx = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, px(v)]));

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
      minHeight: { tap: px(t.tap.ios), 'tap-android': px(t.tap.android) },
      minWidth: { tap: px(t.tap.ios), 'tap-android': px(t.tap.android) },
    },
  },
  plugins: [],
};
