# @tutoria/app

Expo universal app (iOS, Android, Web) for students and guardians. Rules: `apps/CLAUDE.md` (PR #1) and the root `CLAUDE.md`. Visual system: `DESIGN.md`.

## Run

From the monorepo root (pnpm 10 via `packageManager`):

```bash
pnpm i
pnpm dev --filter @tutoria/app      # expo start (press w for web)
pnpm --filter @tutoria/app test
pnpm --filter @tutoria/app lint
pnpm --filter @tutoria/app typecheck
```

Start Metro **from `apps/app`** (turbo does this). NativeWind's Tailwind process looks for `tailwind.config.js` in the current directory.

## Structure

```
src/app/            Expo Router routes (SDK 58 keeps routes under src/app)
  (auth)/welcome    shell welcome
  guardian/(tabs)/  Inicio, Calendario, Material, Plan, Reportes  (+ guardian/settings outside the tab bar)
  student/          Hoy, Materias, Plan, Logros
src/components/     nav/ (NativeTabBar on iOS/Android, WebTabs rail/bar on web), ui/
src/lib/            i18n, Sentry init, scrubbing
src/theme/tokens.*  DESIGN.md tokens (also feed tailwind.config.js)
```

Navigation is adaptive: native tabs (`expo-router/native-tabs`) give the iOS tab bar and the Material navigation bar; on web, `_layout.web.tsx` renders a left rail from 768 px and a bottom bar below.

## Notes

- Dark-only app: `darkMode: 'class'` in Tailwind because Expo sets the color scheme from `app.json`.
- Sentry is off unless `EXPO_PUBLIC_SENTRY_DSN` is set; every event and breadcrumb goes through `src/lib/scrub.ts` (ids only).
- Barlow Condensed is bundled through `@expo-google-fonts/barlow-condensed` + `useFonts`.
