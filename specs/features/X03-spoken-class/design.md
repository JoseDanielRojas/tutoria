# X03 Spoken class: frontend design

Companion to `spec.md`. Server facts checked on JoseDanielRojas/tutoria#81 (`efbf3ed`); app facts on `feat/X01-R11-tutor-avatar`.

## Approaches considered

| | How it works | For | Against |
|---|---|---|---|
| **A. Listen on the device, turns through today's API (chosen)** | The device turns voice into text. The text is a normal turn. Frankie's sentences are spoken as they arrive | The child's voice never leaves the device. The engine, the grading, the safety check, the budget and the history are the same as in writing. No new provider | Old phones and some browsers cannot do it. It may understand young children worse. The wait is the sum of three steps |
| B. A voice-to-voice model from a provider | The child's audio goes to a model that answers with audio | The most natural turns and interruptions | The child's voice goes to a third party. The model would talk before our engine, grading and safety check decide. Another price and another rule on minors |
| C. As A, but the cloud turns voice into text | Only the listening changes | Works on more devices | The child's voice leaves the device: changes the decision of 2026-12-14 |

A is built so that C is only a change of the listening piece (`Listener` below), if Jose ever decides it.

**Interrupting.** Tap (chosen for the first version) or voice. By voice, the microphone has to be open while Frankie sounds, and the recognizer would write down his words. The library has an echo option for iOS only, so voice stays as *Should* and depends on the trial.

## What the devices can do

Taken from the documentation of [expo-speech-recognition](https://github.com/jamsch/expo-speech-recognition) and of [MDN](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/available_static), read on 2026-12-28. **Phones have not been tried yet**; that is task 1. Chrome on one Windows computer has been tried with the mockups (see *Trial results*).

| | On the device | Continuous listening | Echo option | Notes |
|---|---|---|---|---|
| iOS 17+ | yes | yes | yes | the echo option may lower the speaker volume |
| Android 13+ | yes, after downloading the language | yes | no | the download is started with a call of the library |
| Android 12 and older | no | no | no | writing only |
| Web | only if the browser says `available` for local processing (`processLocally`); if it says `downloadable`, after downloading the language | works in Chrome on Windows; other browsers to be tried | to be tried | otherwise writing only; never the browser's online recognition |

If the language is missing but can be downloaded, the app offers it before the class with one sentence. It never starts the download by itself, because it may use the family's mobile data.

## API

| Need | Call | Query key |
|---|---|---|
| Send what was said | `POST /v1/sessions/:id/turns` with `text` and `via: 'dictation'`; `choice` and `fill` for matched answers | the M05 stream |
| Answers in assessments | the M06 autosave, with `via: 'dictation'` | M06 keys |
| Permission | in `StudentMe` (new) | `['me']` (shared) |
| Frankie's voice | ADR 0002 | — |

Proposed contract, in `packages/contracts` (both developers review it). The schemas are strict, so the app sends the new fields only after the server accepts them.

```ts
/** TurnRequest: how the student will receive the reply. Absent = text. */
delivery: z.enum(['voice', 'text']).optional(),

/** TurnInput `text`: a message even if a typed question is pending. Absent = as today. */
intent: z.literal('message').optional(),

/** Student and StudentMe: the guardian allows speaking. Changed only by a guardian. */
voiceAllowed: z.boolean(),
```

## Data

One column in `students`, `voice_allowed`. The initial value for existing students follows open question 1; until it is decided, `false`. No table for audio: there is no audio. What was said is saved as the text of a normal message.

## Engine / AI

- Number words in the math grader (dependency 1): proposed in `normalizeMathInput`, only when the key is mathematical. Doing it in the app would break questions such as «escribe el número con letras», and the app does not know the type of key.
- BE-ENG-16 and the length of spoken answers (dependency 3).
- With `delivery: 'voice'`, the prompt asks for short sentences that sound well, and for tables and formulas on the whiteboard. It needs evals, which cost money.

## UI

One hook owns the conversation; M05 and M06 screens only draw its phase.

| Phase | Microphone | What the screen says |
|---|---|---|
| `speaking` | closed | the sentence, and «Toca para interrumpir» |
| `listening` | open | «Te escucho»; at 12 s, «Tómate tu tiempo. Te sigo escuchando» |
| `hearing` | open | the words as they arrive |
| `confirming` | open | «Escuché **cuatro**. ¿Es tu respuesta?», with «Sí, enviar» and «Repetir» (with options: «Enviar») |
| `settling` | open | the option chosen; if it was said, «Escuché **dos sextos**. Si no era esa, toca otra.» |
| `thinking` | closed | «Frankie está pensando» |
| `muted` | closed, until a tap (R22) | «Micrófono apagado. Tócalo para hablar» |
| `stopped` | closed | card, pause, no connection, background |

```
apps/app/src/features/voice/
  conversation.ts        pure reducer: phase + event -> phase + effects
  end-of-turn.ts         turnPause(grade, text, alreadyExtended) -> ms
  match-option.ts        matchOption(said, options, language) -> id | null
  settle-choice.ts       settleChoice(source, said, screenReader) -> { waitMs } | { ask: true }
  voice-command.ts       voiceCommand(said, context) -> command | null
  spoken-math.ts         mathInWords(latex, language) -> string
  sentence-queue.ts      complete sentences of a stream, in order, once each
  availability.ts        permission + device + language -> speak | reason
  listener.ts            Listener interface and the on-device implementation
  use-conversation.ts    joins the reducer, Listener, the voice and the M05 stream
  components/ModePicker.tsx, MicButton.tsx, HeardLine.tsx, ConfirmAnswer.tsx
```

- `Listener` has `start(language)`, `stop()` and the events `words`, `final`, `error` and `closed`. Tests use a fake one. The real one always asks for on-device recognition, does not save audio, and does not start if it is not available.
- `spoken-math.ts` extends the current `speakable()` of `features/session/speak-segments.ts`, which reads «1/2» as is. The read-aloud of M05 gets it too.
- `sentences()` in the same file is reused by the queue. A sentence is complete at its final mark, not at the period of «3.5» or «1.».
- The end of a turn is decided by the app, with the time since the last new word, because the wait of the recognizer is different on each system.
- A stopped voice, a finished one and a failed one all give the same event, so the conversation cannot stay waiting for a sound.
- The wait of `settling` belongs to the reducer, not to the option cards, so M05 and M06 behave the same. It is cancelled by a new choice, «no», a help button or leaving the question, and it stops while something is being heard, so that a slow «no» is not cut. The turn is sent once, with one `clientTurnId`.
- `muted` is a choice of the student, kept apart from the phase. When a turn would go to `listening`, the reducer goes to `muted` instead, and the `Listener` is released, not only paused.
- The `Listener` has one language. Changing it closes the recognizer and opens another one. When it can, the app does it while Frankie speaks, so the wait is not noticed.
- The `Listener` also gives the event `unclear`: there was sound for some time and no words came out. Without it, a short answer that was lost looks like silence, and the child thinks that the app is broken.
- No new library: `expo-speech-recognition` is the one M05b already asks for.

## Copy samples

| Where | Text |
|---|---|
| Start | «¿Cómo quieres participar?» · «Hablar. Como en una llamada» · «Escribir. Con el teclado» · «Puedes cambiar cuando quieras.» |
| Before the system asks | «Para oírte, Frankie necesita el micrófono. Tu voz no se guarda.» |
| Not allowed | «Tu encargado todavía no ha autorizado la voz. Mientras tanto, puedes escribir.» |
| Microphone denied | «El micrófono está apagado en este equipo. Pídele a tu encargado que lo encienda. Mientras tanto, puedes escribir.» |
| Device cannot | «En este equipo Frankie no puede oírte. Aquí puedes escribir.» |
| Not understood | «No te entendí bien. ¿Me lo repites?» · second time: «¿Lo escribimos?» |
| Sound with no words | «Te oí muy cortito. ¿Me lo dices otra vez?» |
| Language to download | «Para oírte sin enviar tu voz, el navegador necesita descargar el inglés una vez.» · «Descargar inglés» |
| Option heard | «Escuché dos sextos. Si no era esa, toca otra.» |
| Not understood after choosing | «No te entendí. ¿Envío dos sextos?» |
| Option not found | «No encontré esa respuesta. Dila otra vez o tócala.» |
| Answered by touch | «Esta se contesta con los dedos.» |
| «No sé» | «No pasa nada. Te doy una pista.» |
| Long silence | «Cerré el micrófono. Tócalo cuando quieras seguir.» |
| Timed mock exam | «El tiempo sigue mientras te leo la pregunta.» |
| No connection | «Frankie no te escucha sin conexión. Tu clase está guardada.» |
| Guardian's switch | «Hablar con Frankie» · «Su voz se convierte en texto en el mismo equipo. No se graba ni se envía.» |

## Risks

- **The device understands children badly,** above all in grades 1 to 3, or with a Costa Rican accent. It is not known. Task 1 measures it before anything else is built, and R12 lets the child correct it before it is graded.
- **A wrong option is sent before the child corrects it** (R30). A mistap, or a word heard as another option, would count as a mistake. The option must match only one (R13), a «no» stops it, and the trial counts how many are corrected and how many should have been. If there are too many, the moment gets longer or grades 1 to 3 go back to confirming.
- **One short word is lost.** Many answers of a class are one word or one number. The mockup asks for it again, but asking often is tiring. Task 1 counts it apart, and shows whether a tap or a longer phrase («son seis») has to be suggested.
- **The pause is wrong:** too short cuts a child who is thinking, too long feels slow. It is one number per level, set with the trial.
- **It hears another person or the television.** The words are on screen, graded answers are confirmed or can be corrected, and the microphone can be closed with one tap. The words of a brother or sister may still reach a message; they are treated as any other text.
- **The wait is long.** It adds the pause, the tutor's first sentence and the voice. Sentence by sentence (R05) is what reduces it most; with the cloud voice it depends on dependency 6.
- **A child tells something serious out loud.** Same check as in writing. The card stays silent (R23), and the abuse alerts are those of #17.

## Trial results

To be filled in by task 1.

**Before the trial: what the mockups showed (2026-12-29).** One Windows computer, Chrome, on-device recognition, **an adult and recordings, no children**. It says nothing about phones or about how children are understood.

| What | Result |
|---|---|
| Fractions in Spanish, recorded («dos sextos», «tres cuartos», «tres sextos») | heard right, and sent or asked as R30 and R31 say |
| «Seis» alone, recorded and very short | **not heard**; the screen asked to repeat it |
| «Son seis partes», recorded | heard right |
| Talking with the fractions class, one adult | it hears them, after fixing the microphone |
| English | **not tried**: the language is not downloaded on that computer. Only tested with a fake recognizer |
