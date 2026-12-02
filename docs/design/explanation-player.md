# Explanation player: avatar, subtitles and explanation animations

Status: Draft by Developer A (Errol) · 2026-12-01 · needs review by Developer B (José) for the contract and backend parts.
Mock: `docs/design/mocks/session-explain.html`. Related: `specs/frontend.md` FE-SES-*, `specs/backend.md` §6.3-6.5, `PRODUCT.md`.

## Intent

During the **explain** step of a pillar, the student should feel that *someone is teaching them*, like a private teacher at the table, and be visually committed to paying attention. Today an explanation is only streamed text in the conversation, which reads like a chat. This adds:

1. **A teacher avatar** that appears and speaks the explanation (device voice), with **subtitles** the student can turn on or off.
2. **Explanation animations** that dramatize the example ("a ball split into 2, then into 4") so the student can picture it.
3. **A growing bank of animations**, curated by the team, that **the AI tutor picks from during the class** when one fits.
4. **Replay of any explanation**, not only the last message.

## Decisions (confirmed by Developer A)

| Topic | Decision |
|---|---|
| Who chooses animations | The AI tutor, during the class, from the bank. No teacher portal. |
| Avatar | **Frankie, one fixed teacher character**, illustrated and animated (not a real person, not photoreal). More characters may be added later. |
| Subtitles default | **By grade**: on from 3rd grade up; off in 1st-2nd (voice leads). A CC button toggles them; the choice is remembered per student. |
| Layout | **Approach A + full screen**: the whiteboard zone becomes a player while an explanation runs; a button expands it to full screen; it returns to the whiteboard when it ends. |

## Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | Player inside the whiteboard zone | Keeps the four zones (FE-SES-01), pillars and help always visible; less space on phone | **Chosen**, with a full-screen button |
| B | Full-screen "class mode" for every explanation | Maximum attention, but hides pillars and help and breaks the four zones | Available on demand through A's full-screen button |
| C | Avatar always present beside the conversation | Constant company, but distracting during practice and costly on phone | Rejected |

## Goals

- The explanation is the visual center of the screen while it plays: avatar + animation + subtitles.
- Every explanation in the session can be replayed from the conversation (`▶ Repetir`) and from the player.
- Works on phone, tablet and web; works offline-tolerant (replay does not call the server).
- Fully accessible: subtitles, transcript text available, Reduce Motion respected, all controls ≥ 44 pt.

## Non-goals (Phase 1)

- No photoreal avatar, no real person's likeness, no camera.
- No server-side TTS voice and no phoneme-accurate lip sync: the device voice (expo-speech, Web Speech API) drives a simple "speaking" mouth state. A premium voice is a later, budget-checked decision.
- No generated video or AI-generated animations at runtime: animations come only from the curated bank.
- No teacher portal.

## Anti-goals

- The avatar must never become an entertainment mechanic: no dancing, rewards or "watch another" autoplay. One explanation plays when the engine is on the `explain` (or `reexplain`) step, then the class continues.
- The avatar never appears during assessments or verification questions (it would read as a hint).

## How it works

### Screen (FE)

- **Player** (whiteboard zone): stage with the animation (or the student's book page when there is no animation), the avatar at the lower left of the stage, subtitles over the bottom of the stage, controls: play/pause, replay, CC, full screen, progress with time.
- **Phone:** the player opens at the top in place of the collapsed whiteboard bar while an explanation plays, then collapses back.
- **Full screen:** the same player fills the screen; a visible "Salir" button and system Back/Escape exit; subtitles and controls stay.
- **Conversation:** an explanation appears as a compact item "Explicación · 0:45 · ▶ Repetir · Ver texto" (the text is the transcript and is also what screen readers read).
- **Help buttons** stay visible. "No entendí" while an explanation plays = the engine treats it as a failed check and picks a new approach (BE-ENG-13), which may use a different animation.
- **Reduce Motion:** the animation shows its final key frame as a still with step captions; the avatar does not animate.

Proposed requirement IDs (to add to `specs/frontend.md` in the spec PR):

| ID | Requirement |
|---|---|
| FE-EXP-01 | When a `ui.component explanation` arrives, the whiteboard zone shall become the explanation player and play it with the device voice. |
| FE-EXP-02 | The player shall show subtitles synced by segment; default on from grade 3, off for grades 1-2; a CC toggle shall persist per student. |
| FE-EXP-03 | Every explanation in the session shall be replayable from the conversation and the player without a server call. |
| FE-EXP-04 | The player shall offer a full-screen mode with a visible exit, honoring system Back/Escape. |
| FE-EXP-05 | Where Reduce Motion is on, the player shall show still frames with captions instead of animation. |

### Contract (`packages/contracts`, needs both developers)

New `UiComponent` variant, sanitized like every client-facing component:

```ts
explanation {
  explanationId: string,
  segments: { text: string, cue?: string }[],   // spoken + subtitled one by one; cue = animation marker
  animation?: { animationId: string, version: number, url: string },  // signed or CDN URL
  fallbackBlocks?: WhiteboardBlock[]            // used when no animation fits
}
```

### Backend and AI (Developer B)

- New tutor tool, e.g. `explain(segments, animationId?)`, offered only when the engine directive is `explain` or `reexplain`; the engine still decides the step (CLAUDE.md: prompts produce wording, not transitions).
- The tool input includes the candidate animations for the current objective (top few by tag match), so the model chooses from a short, relevant list and never invents an id.
- New global table (admin-managed, like `template_*`): `explanation_animations` (id, subject, grade range, concept tags, objective/template links, description for the model, file path, duration, version, status). RLS: read for authenticated, write service only.
- Admin panel (M12): upload, tag, preview and retire animations.
- Evals: cases asserting the tutor picks a fitting animation when one exists, and none when none fits.
- Replay is client-side from the persisted `session_messages.ui_components`; no extra AI cost.

### Content production

- Animations: 2D vector (Rive or Lottie, decided at build), one concept each, 10-40 s, with cue markers matching segments. Start with the pilot grades and subjects.
- Avatar: one illustrated character with idle, speaking and pointing states; produced by an illustrator/animator. The mock character is a placeholder.

## Open questions

- Rive vs Lottie for the bank and avatar (interactivity and cue markers favor Rive).
- Whether guardians can disable the avatar entirely (setting) for children who find it distracting.
- How the bank's initial set is chosen (pilot grades/subjects are still open in Phase 0).
