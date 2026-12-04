# Frontend demo (`demo/frontend`)

A preview branch to try the app's frontend in one place. **Do not merge it**: it only combines open
draft PRs and is rebuilt when they change.

It contains:

- the M01 stack up to the API client transport (#6, #20 to #25, #27 to #32, #34 to #38, #40);
- theme v2 (#31) and the FRANKIE TUTORIA brand lockup and favicon (#33).

Not in it yet: the M1 contract (#8) and the API client wiring (task 1b, which waits for #8), so
screens that load data from the API show their error state.

## Run it

```
git fetch origin
git checkout demo/frontend
corepack pnpm i
corepack pnpm dev --filter app
```

Open http://localhost:8081 (press `w` in the Expo terminal if it does not open).

## What you can see

- Without any env vars: welcome, sign-up and sign-in screens, and the student area through
  "Ver modo estudiante (desarrollo)".
- With a local Supabase (`pnpm db:start`) and `EXPO_PUBLIC_SUPABASE_URL` /
  `EXPO_PUBLIC_SUPABASE_ANON_KEY` in `apps/app/.env.local`: sign up and reach the guardian screens.
  Calls to the API still fail until task 1b lands.
- Narrow the window below 768 px for the phone layout (bottom tabs); wider shows the web rail.
