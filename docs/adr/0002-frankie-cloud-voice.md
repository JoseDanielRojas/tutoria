# ADR 0002: Give Frankie one natural voice from a cloud text-to-speech service

- Status: Proposed (needs Jose's approval on money, privacy and the voice, and Developer B's review of the contract, database and `packages/ai` changes)
- Date: 2026-12-17
- Deciders: Jose (product owner), Developer A (frontend), Developer B (backend)
- Spec: `specs/features/X01-frankie-brand/` (X01-R18, lip movement; FE-SES-11, read-aloud; M05-R20, M05-R24)
- Depends on: ADR 0001 and spec PR #74 (Rive avatar and lip movement)

## Context

Today Frankie reads its messages with the device voice (`expo-speech`). The trial of the Rive avatar (2026-12-17) showed three limits:

- **The voice sounds robotic, and it changes with the device.** On Windows it is «Raúl», on an iPhone or an Android phone it is another voice, so Frankie has no voice of its own. The brand wants a warm character that children love; a GPS-like voice works against that.
- **The mouth can only guess.** Device voices report when they start and end, and at best when each word starts, but never which sound is playing.
  - The spike now jumps to each word and rescales the letter timings to the real speed of the voice (`spike/X01-rive-web`, commit `e663184`). That is much better.
  - Inside a word the timings are still a guess.
- **English needs an English voice on the device.** English is a subject. When the device has no English voice, English parts are read with the Spanish voice (M05-R24 already warns about it).

Text-to-speech (TTS) services in the cloud solve all three:
- their voices sound human and can be warm and expressive;
- the same voice plays on every device, in Spanish and English;
- they return the exact time of each letter or sound, so the mouth can follow the voice exactly.

## Decision (proposed)

1. **Frankie speaks with a cloud voice from ElevenLabs**, one voice per tutor style (Amigable, Dinámico), chosen by Jose after a listening test.
2. **The device voice stays as the fallback.** It is used:
   - with no connection;
   - when the family's AI budget is used up;
   - when the cloud request fails;
   - when the guardian turns cloud voices off (if Jose wants that switch).

   The class never waits on the cloud voice and never fails because of it.
3. **All calls go through the server and `packages/ai`** (CLAUDE.md: apps never call third parties directly). The server records the spend in `ai_usage` and applies the family budget. The API key lives only in the server's secrets.
4. **The mouth uses the voice's own timings.** The letter-to-mouth map of X01-R18 stays; only the timings change, from guessed to measured.
5. **The text sent is only Frankie's message, never the student's.** Nothing is logged (M05-R22).

## Options considered

| Option | Natural, child-friendly voice | Mouth in step | Cost (list prices, to confirm) | Notes |
|---|---|---|---|---|
| **Device voice** (today) | No: robotic, different on every device | Approximate (word events plus guessed letters) | Free | Works offline. Stays as the fallback in every option. |
| **ElevenLabs** (proposed) | Best of the three: expressive, large Latin American voice library, custom voice design | Exact: per-character timings ([docs][el-ts]) | About USD 0.08 per 1,000 characters (Multilingual v2, v3, v4), about USD 0.04 on Flash or Turbo ([pricing][el-price]) | Same voice in Spanish and English. Terms and data retention need review (see *Privacy*). |
| **Azure AI Speech** | Good; many Spanish neural voices | Returns mouth shapes directly (visemes) ([docs][az-vis]); Spanish support for visemes to be confirmed | Lower than ElevenLabs | Plan B if cost decides. Check for a Costa Rican voice. |
| **Amazon Polly** | Correct but less expressive (Mia, Andrés in es-MX; Lupe, Pedro in es-US) ([voices][polly-v]) | Returns visemes and word timings for es-MX and es-US ([es-MX table][polly-mx]) | Similar to Azure | Least natural of the cloud options. |

ElevenLabs is proposed because the brand goal is a voice that feels like a character, and its per-character timings plug straight into the existing lip-sync code. Azure is the fallback choice if the cost or the terms do not work out.

## How it works

```
Student's device                      API (apps/api)                     packages/ai           ElevenLabs
 turn.completed, read-aloud on
 POST /v1/sessions/:id/messages/:messageId/speech
                                      load the tutor message (RLS),
                                      check the family budget  ───────▶  tts.synthesize(text,
                                                                          voice, language)  ───▶  speech + timings
                                      store the audio in a private
                                      bucket, record ai_usage ◀─────────
 ◀── { audioUrl (signed, ≤ 10 min), durationMs, marks: [{ at, ms }] }
 play the audio; the mouth follows `marks`
```

- **When:** only when read-aloud is on for that message (FE-SES-11; on by default for grades 1-3, M05-R20). No audio is made for students who do not use read-aloud.
- **What the app gets:**
  - a signed URL to the audio (private bucket, valid ≤ 10 minutes, like photos);
  - the duration;
  - `marks`: the index of each letter in the text with the time it is spoken.

  The lip-sync player plays the same mouths it plays today, at those times.
- **Languages:** one request per language part (M05-R24), with the same voice, so English is read by Frankie in English.
- **Tutor style:** each style has its own voice id, stored as server configuration next to the model ids (`packages/ai/src/models.ts` or a sibling `voices.ts`).
- **Speed:** a short pause before the first word. Streaming can come later if the wait is noticeable.

## Changes this needs (for review, not done)

| Where | Change | Owner |
|---|---|---|
| `packages/contracts` | New endpoint schema: `POST /v1/sessions/:sessionId/messages/:messageId/speech` → `{ audioUrl, durationMs, marks: [{ at: number, ms: number }], language }`. A contract change, reviewed by both developers. | A + B |
| `packages/ai` | `elevenlabs/client.ts` behind a `TextToSpeech` interface, with a fake for tests; new feature `tts` in `AiFeature`, budget policy `enforce` (when exceeded, the app falls back to the device voice); its price in `pricing.ts`. | B |
| Database | `ai_usage` measures tokens today. TTS is billed by characters: add a `characters` column (or an agreed mapping). The audio bucket is private, under `family_id/`, with a short lifetime (for example 24 h) and deletion with the family. Needs a migration, RLS tests and a cleanup job. | B |
| `apps/api` | The endpoint: parse, load the message with `withUserContext`, call `packages/ai`, store the audio, sign the URL. | B |
| `apps/app` | Play the audio (an audio playback dependency, for example `expo-audio`, needs approval); feed `marks` to the lip-sync player; fall back to `expo-speech`. | A |
| Spec | Update X01-R18 (timings from the voice when available) and add a requirement for Frankie's voice and its fallback. | A |

## Privacy and legal (questions for Jose)

- **What is sent:** Frankie's message text only. It can include the student's first name or nickname and the topic. Student messages, photos and extracted text are never sent.
  - Option: replace the student's name in the spoken text with nothing or a neutral word, so no name leaves the server for TTS.
- **ElevenLabs terms:**
  - The terms say people under 18 may not use the services ([terms][el-terms]). Children would not use ElevenLabs directly; TutorIA would be the customer, as with Claude. This still needs a legal check, and a data processing agreement.
- **Data retention:** «Zero Retention Mode» (deleted once the request completes, set per request with `enable_logging=false`) is for enterprise customers only ([docs][el-zrm]). On other plans the request text may be kept by ElevenLabs.
  - Option: an enterprise agreement.
  - Option: start with name removal (above) and confirm what the standard plan keeps.
- **Listening test:** the ElevenLabs web playground is not covered by zero retention, so the test uses sample sentences with no student data.

## Cost (estimate, to confirm with the official price page)

Assumptions: Frankie reads about 4,000 characters per class, and a student who uses read-aloud has 20 classes a month.

| Model tier | Per class | Per student per month |
|---|---|---|
| Multilingual v2, v3, v4 (≈ USD 0.08 / 1,000 chars) | ≈ USD 0.32 | ≈ USD 6.40 |
| Flash or Turbo (≈ USD 0.04 / 1,000 chars) | ≈ USD 0.16 | ≈ USD 3.20 |

Ways to lower it:
- audio only when read-aloud is on (most older students will not use it);
- the faster, cheaper tier if it sounds good enough in the listening test;
- cache fixed phrases that carry no student data (greetings, praise), shared by all families;
- the family budget already caps the spend; past it, Frankie uses the device voice.

Jose decides whether this fits the price of the plan and the AI budget per family (CLAUDE.md: ask on anything that touches money).

## Consequences

- Frankie gets one recognizable voice on every device, in Spanish and English, and the mouth follows it exactly.
- New monthly cost per active read-aloud student, a new third party that receives tutor text, and a new server secret.
- Read-aloud needs the network for the cloud voice; offline it falls back to the device voice, so nothing breaks.
- One more app dependency for audio playback, and a contract change.

## Next steps if approved

1. **Listening test (no code, free tier):**
   - Jose or Developer A creates the ElevenLabs account; Claude never creates accounts or handles the key.
   - 3-4 warm Latin American voices read the same 3 sample lines (a greeting, an explanation, a celebration), in Spanish and one English line.
   - Jose picks a voice for each style.
2. **Legal and privacy decision** on the terms, retention and name removal.
3. **Spec PR** with the requirement and contract, then the backend (B) and app (A) tasks.

## Open questions

1. **Approve the cloud voice and the provider** (Jose, money): ElevenLabs, Azure as plan B, or stay with the device voice.
2. **Budget** (Jose, money): the expected monthly cost per student, and whether TTS counts against the same family AI budget.
3. **Privacy** (Jose, legal): enterprise zero retention, or removing the student's name from spoken text, or both.
4. **The voices** (Jose, brand): one per style, picked after the listening test; neutral Latin American or Costa Rican accent.
5. **Guardian switch** (Jose): can a guardian turn cloud voices off and keep the device voice?

[el-ts]: https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps
[el-price]: https://elevenlabs.io/pricing/api
[el-zrm]: https://elevenlabs.io/docs/eleven-api/resources/zero-retention-mode
[el-terms]: https://elevenlabs.io/terms-of-use
[az-vis]: https://learn.microsoft.com/azure/ai-services/speech-service/how-to-speech-synthesis-viseme
[polly-v]: https://docs.aws.amazon.com/polly/latest/dg/NTTS-main.html
[polly-mx]: https://docs.amazonaws.cn/en_us/polly/latest/dg/ph-table-mexican.html
