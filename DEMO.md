# See the latest TutorIA (`demo/latest`)

A preview branch with everything built so far in one place: the app, Frankie with his voices, and the
backend. **Do not merge it and do not build on it.** It combines open draft PRs and throwaway tests.
It replaces `demo/frontend` (Dec 3), which is out of date.

## Run it

Requirements: Node 22 and Chrome or Edge. No keys, no database.

```
git fetch origin
git switch demo/latest
corepack pnpm i
cd apps/app
corepack pnpm web
```

Open http://localhost:8081. Run it from `apps/app`; the first load takes a minute or two.

## What to open (no account needed)

| Address | What it shows |
|---|---|
| http://localhost:8081/student/frankie-lab | **Frankie Lab**, friendly style: 8 poses, lip movement and his voice ("Voz en la nube") |
| http://localhost:8081/student/frankie-lab?frankie=dynamic | **Frankie Lab**, dynamic style, with his own voice |
| http://localhost:8081/student/session-preview | A full tutoring session with sample turns. The top bar moves Frankie (A, B, C) and restarts the class |
| http://localhost:8081/student | Student area |
| http://localhost:8081/welcome | Welcome, sign-up and sign-in |

- Turn the sound on. Browsers only play audio after a click, so press a voice button.
- "Hablar" uses the computer's own voice, which sounds different on each machine. The buttons under
  "Voz en la nube" play the chosen voices.
- Make the window narrower than 768 px to see the phone layout.
- Frankie's animation and the voices are web only for now. The phone app shows the still Frankie.

## Guardian screens and materials

These need an account, so they need the backend: Docker, `pnpm db:start`, `apps/api/.env` (see
`apps/api/.env.example`) and, in `apps/app/.env.local`, `EXPO_PUBLIC_API_URL`,
`EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`. The app and `integration/backend` are
merged here, but this full path has **not been tested together yet**.

## What is in the branch

- App: accounts and profiles (#20 to #40, #52), materials (#53 to #65), tutoring session (#67 to #73),
  FRANKIE TUTORIA brand (#31, #33, #59).
- Not in a PR yet: Frankie on the whiteboard, his Rive animation, lip movement and voice samples.
- Backend: `integration/backend` (#41).

Specs waiting for a decision: #74 (Rive Frankie), #75 (cloud voice), #76 (link a device with a code).

The voice samples were made with ElevenLabs (elevenlabs.io) to choose a voice. They are for review only,
not for the product. The art and the voices are drafts until the brand is approved.
