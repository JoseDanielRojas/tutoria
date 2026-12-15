# M05b Advanced answers: frontend design

Companion to `spec.md`. Builds on M05 (dock, whiteboard renderer, turn runner) and M03 (camera, image preparation, upload).

## Approaches considered

**Dictation**
- **A. On-device only (chosen).** Platform recognizers with on-device recognition required; no mic where unavailable. The student's voice never leaves the device; no new consent.
- B. Cloud recognition (Apple, Google, the browser's online service). Works almost everywhere, but a minor's voice goes to third parties; likely a new consent and a privacy-policy change. Rejected for the pilot.

**Matching**
- **Taps (chosen):** one on each side makes a pair; the same on phone, desktop and screen reader.
- Drag lines between columns: harder on phone, still needs a button alternative.

**Math input**
- **A. Plain text with live preview (chosen).** The keypad writes the mathjs syntax the server grades; KaTeX draws it under the field. No conversion step that can fail.
- B. Visual 2D editor (e.g. MathLive). Most natural for young students, but it is a web component (one web view per field on native, focus and keyboard issues), a large dependency, and its output has to be converted to mathjs text.

## Components

```
src/components/answers/
  MathKeypad          keys, «Más» panel, cursor; writes into a MathField
  MathField           text value + cursor + preview (uses the M05 formula renderer)
  FillBlanksAnswer    stem with numbered fields (inline / below for blanks in formulas)
  OrderingAnswer      cards with grip (Gesture Handler + Reanimated) and ↑ ↓
  MatchingAnswer      two columns, tap-to-pair, pair numbers
  StepsAnswer         list of MathFields, add/remove/move, «Enviar foto del cuaderno»
  PhotoAnswer         camera (M03, single shot) → CropView → prepare → upload → photo turn
  CropView            image with draggable corners; crop via expo-image-manipulator
  DictationButton     capability check, permission on first tap, listening state
src/platform/
  speech-recognition.native.ts   expo-speech-recognition, on-device required
  speech-recognition.web.ts      Web Speech API, only with local processing confirmed
```

Each answer component has the shape `({ question, disabled, onSubmit(input: TurnInput) })` so M06 can reuse it (M05b-R13). The M05 dock picks the component by `question.type`, replacing `ComingSoonAnswer`.

## Math text

- **Grammar written by the keypad:** digits, `.` (the comma key writes `,` on screen and `.` in the sent value), `+ - * / = ( ) ^`, `sqrt(`, `x`, `pi`, `%`, `< > <= >=`. × and ÷ are shown on screen and sent as `*` and `/`.
- **Preview:** a small pure function `mathTextToTex(text)` (tokenize, then build TeX for fractions, powers and roots with grouping by parentheses), unit-tested, rendered with KaTeX. Invalid input falls back to the raw text. mathjs is not added to the app.
- **Keyboard on web/desktop:** a physical keyboard types directly into the MathField; the keypad stays available.

## Fill blanks layout

- Split the stem on `___` into segments; count must equal `blanks` (else show fields below the stem, in order).
- A blank inside `$…$` math renders as `\boxed{n}` in the formula, with field n listed below; blanks in plain text render as inline fields.
- Keypad vs keyboard per field: `blankKinds` when present; until then, Frankie's keypad when the topic's subject is math (never in English topics), with a switch button on each field.

## Ordering drag

- Long-press-free drag from the grip (Gesture Handler `Pan`), Reanimated shared values for positions, layout animation 150-250 ms (none with Reduce Motion).
- ↑ ↓ buttons and keyboard arrows call the same `move(from, to)`; an accessibility announcement says «Fracción 1/2, posición 2 de 4».

## Photo answer

1. Camera from M03 (`MaterialCamera` in single-shot mode, framing guide, dark-photo check) or the gallery.
2. `CropView`: the photo fills the stage; four corner handles; «Tomar otra» / «Usar foto». Default crop: the whole image minus 4 % margins.
3. `prepareImage` (M03): crop, resize ≤ 2048 px, JPEG 0.8, EXIF dropped.
4. `POST /v1/uploads {purpose:'answer_photo', contentType:'image/jpeg', sizeBytes}` → `PUT` → turn `{kind:'photo', questionId, uploadId}` through the M05 turn runner (retries keep the same `uploadId` and `clientTurnId`).
5. The local file is deleted after `turn.accepted`.

## Dictation

- Capability: native `getSupportedLocales()` / `supportsOnDeviceRecognition()` checks for the answer language: Spanish `es-CR`, falling back to `es-419`, then `es-ES`; English `en-US`, then `en-GB` (M05b-R14); recognition starts with on-device required and interim results on. Web: `SpeechRecognition.available({ langs: [<answer language>], processLocally: true })` (or the browser's equivalent); if the API or local processing is missing, no mic.
- Permission is requested on the first tap. Denied: a short note «Puedes escribir tu respuesta» and the mic hides for the session.
- Stops on tap, 3 s of silence, leaving the screen, or app background. Recognition events are never logged except `{event:'dictation', outcome}`.
- `expo-speech-recognition` is a native module: it needs a development build (not Expo Go).

## Copy samples (es-CR, «tú», drafts for Jose)

- Matching hint: «Elegiste 2/5. Ahora toca su pareja.»
- Photo: «Recorta tu respuesta» · «Solo tu cuaderno, sin caras ni nombres.»
- Dictation: «Te escucho… toca para terminar» · denied: «Puedes escribir tu respuesta.»
- Keypad switch: «Usar el teclado de Frankie» / «Usar el teclado del teléfono».

## Risks

- **New dependencies** (asked before installing): `expo-speech-recognition` (native module, development build). The rest reuses M03/M05 dependencies.
- **On-device Spanish availability** varies by device and OS version: some students will not see the mic. Measured in the pilot; cloud recognition would need its own privacy decision.
- **Web local speech** is new in browsers; most desktop browsers will show no mic at first.
- **Grammar drift:** if the server's math parser changes, the keypad grammar must follow; the grammar is listed above and covered by tests.
- **Blank kinds** depend on a contract addition; the subject-based fallback may open the keypad for a word blank in a math topic (the switch button covers it).
