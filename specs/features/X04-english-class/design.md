# X04 English class: design

Companion to `spec.md`. Server facts checked on JoseDanielRojas/tutoria#81 (`efbf3ed`); app facts on `feat/X01-R11-tutor-avatar`.

## Approaches considered

Who understands what the student says in an activity, and where:

| | How it works | For | Against |
|---|---|---|---|
| **A. The server, with rules first and the AI only when they fail (chosen)** | The answer is a normal turn. Code looks for the words, quantities and intentions of the activity. If it finds nothing, one short AI call says what the student meant, among the possible intentions | Goes through the safety check. Predictable, testable, cheap. Prices and totals are exact. Same history and resume as the rest of the class | The rules have to be written for each kind of activity. Needs a contract change |
| B. The app alone, with the lesson downloaded | As in the mockup | Immediate, works offline | What the child writes there is not screened for safety and is not in the history. The rules would live in each installed version of the app |
| C. The AI answers each turn | Frankie improvises the scene | The most natural conversation | Each turn costs and takes longer. It may lose the order or get the total wrong. In a guided class it would break X02-R03 |

A live class (X02) uses the same activities. The difference is that there the AI words Frankie's replies, with the state calculated by the rules. It never changes the order by itself.

**One component for the three activities, instead of new question types.** A question has a key, a grade and an effect on the engine. An activity has none of them, so reusing `UiQuestion` would mean exceptions in the grader, in the engine and in assessments.

## API

Proposed in `packages/contracts/src/tutoring`. Both developers review it. The schemas are strict and the unions are closed, so the server must not send an activity to an app that does not know it (see *Risks*).

```ts
/** Text with the parts in another language marked inline (M05-R24): "Para pedir dices :en[a juice]." */
const MarkedText = z.string().min(1);

const ActivityWord = z
  .object({
    id: z.string().min(1),
    text: z.string().min(1), // "an apple"
    meaning: z.string().min(1), // "una manzana"
    /** Key of the picture catalog of the app. Unknown or absent: shown without a picture. */
    picture: z.string().optional(),
  })
  .strict();

export const UiActivity = z
  .object({
    kind: z.literal('activity'),
    activityId: Id,
    language: z.enum(['en']),
    status: z.enum(['open', 'done']),
    content: z.discriminatedUnion('type', [
      z.object({ type: z.literal('words'), words: z.array(ActivityWord).min(3).max(8) }).strict(),
      z
        .object({
          type: z.literal('phrase'),
          pieces: z
            .array(z.object({ text: z.string(), meaning: z.string(), understood: z.boolean() }).strict())
            .min(1)
            .max(6),
        })
        .strict(),
      z
        .object({
          type: z.literal('shop'),
          items: z.array(ActivityWord.extend({ price: z.number().int().positive() }).strict()).min(2).max(8),
          order: z.array(z.object({ itemId: z.string(), quantity: z.number().int().min(1).max(9) }).strict()),
          total: z.number().int().min(0),
        })
        .strict(),
    ]),
  })
  .strict();

/** TurnInput: what the student said, wrote or tapped in an open activity. */
z.object({
  kind: z.literal('activity'),
  activityId: Id,
  action: z.discriminatedUnion('type', [
    z.object({ type: z.literal('text'), text: ShortText, via: z.enum(['keyboard', 'dictation']) }).strict(),
    z.object({ type: z.literal('pick'), itemId: RefId }).strict(),
    z.object({ type: z.literal('finish') }).strict(),
  ]),
}).strict();

/** On tutor messages: the meaning in Spanish of a message that is only in English (R04). */
meaning: z.string().min(1).optional();
```

- The server sends the whole `activity` component again after each turn, with its new state. The app replaces the one with the same `activityId`. No new SSE event is needed.
- `meaning` travels at the end of the message, in `turn.completed`, and is stored with it so that resuming also has it.
- `UiSessionSummary` gets `phrases`, up to 3, with `text` and `meaning` (R29).
- Nothing here is an answer key. The accepted words and the rules stay on the server, and **the meaning of a message must not be sent when it would answer the waiting question** (BE-TUT-05). The server checks it.

## Data

- The state of an open activity is kept in `tutoring_sessions`, next to the engine state: activity id, order, offer, tries. It is deleted with the session. No new table for families.
- The content is a lesson block of X02 (`lesson_blocks.blocks`), which has no family data (X02-R20).
- What the student says is saved as the text of a message, as today.

## Engine

- An activity is not a step. The directive keeps its step (`explain` or `guided_practice`) and the question waits until the activity ends.
- `activity` turns do not produce an `answer`, `message` or `help` event, so difficulty, hints, failures and frustration do not change (R15). This needs no change in the state machine, only in what the API sends to it.
- The understanding rules are pure functions, so they belong in `packages/engine` with their tests: `normalizeEnglish`, `findItems` (with quantities), `phrasePieces`, `shopTurn(state, text)`. The mockup has a first version of them, with the cases that failed while testing it.
- The time of the activity does count for the length of the class (BE-ENG-17). If the class is closing, no activity is started.

What was run on `efbf3ed`:

| Case | Result today |
|---|---|
| Key «that's», answer «that’s» | wrong |
| Key «I'd like», answer «I would like» | wrong |
| Key «please», answer «Please.» | right |
| «A juice please», «A cookie», «Yes», all correct | difficulty 2 → 1, and another activity is offered |
| Messages «A cookie please», «Two juices», «Yes», «No» | the same |

## AI

- **Intent call.** Input: the text, the kind of activity and the list of possible intentions and items. Output: one intention and its items, or `unknown`. It writes no text for the student. Model by role in `packages/ai/src/models.ts`; it records `ai_usage` and respects the budget. Without budget, the class goes on with the rules and the hints.
- **Tutor prompt:** the language marks, the meaning of messages only in English, and not asking for real data (R30).
- **Grading prompt:** the language of the answer, `via`, and the rules of R23 and R24.
- **Evals:** English at primary, secondary and advanced: amount of English by level, marks well closed, short answers, Spanish answers, not giving away the answer in a doubt, personal data in «My name is…», and safety cases in English. `pnpm evals` costs money: ask first.

## UI

```
apps/app/src/features/english/
  marked-text.tsx        text with parts in another language: style, language, press to hear
  activity.tsx           picks the component by content.type
  words-board.tsx        pictures, the one being said, tap to point
  phrase-board.tsx       pieces with their meaning, Escuchar, Despacio
  shop-board.tsx         items, prices, order and total
  language-switch.tsx    ES · EN (shared with M05b-R14)
  pictures.ts            catalog of pictures by key
```

- The boards are drawn in the whiteboard zone of M05, as native components, not in the web view, because they have targets and change with the voice.
- `speechSegments()` of `features/session/speak-segments.ts` already splits by marks and by sentence. It keeps the detector only for old messages. The slower speed is a parameter of the voice.
- With the conversation of X03, the highlighted picture follows the part being said: the event is the start of each part.
- The switch starts with the language of the question or of the activity, and shows it in words: «Te escucho en inglés». Moving it while the microphone is open starts listening again (X03).
- The sentence of R35 is said by the app and comes from `packages/i18n`: the server does not know in which language the device was listening.
- The pictures are drawings of the brand and need Jose's approval, as all art. A word without a picture shows its text at full size.

States: loading, answer being understood, not understood, activity finished, no English voice, no English recognizer, no permission, offline (the text is kept), budget used up, break and care cards.

## Copy samples

| Where | Text |
|---|---|
| Start | «Pide en la soda, en inglés» · «Si no sabes cómo decir algo, toca ES y dilo en español. Frankie te ayuda.» · only writing: «Si no sabes cómo decir algo, escríbelo en español y Frankie te ayuda.» · «Tu pronunciación no lleva nota.» |
| Device cannot listen in English | «Este equipo todavía no puede escuchar inglés sin internet. Puedes oír a Frankie y contestar por escrito.» |
| Listening | «Te escucho en inglés» · «Te escucho en español» |
| Words | «Toca o dime: ¿cuál es *the apple*?» · «Eso es *a cookie*, una galleta.» |
| Phrase, incomplete | «Te entendí: un jugo.» · «Ahora con el inicio: *Can I have a juice, please?*» |
| Phrase, in Spanish | «Te entendí. En inglés se dice así:» · «¿La dices tú?» |
| Phrase, after two tries | «Vamos bien. La seguimos practicando en la soda.» |
| Not understood | «Creo que no te entendí bien. ¿Me lo dices de otra forma?» · in a scene: «*Sorry, can you say that again?*» |
| Not understood, spoken | «Si me hablaste en español, toca ES y dímelo otra vez.» · «Si me hablaste en inglés, toca EN y dímelo otra vez.» |
| «No entendí» | «Te dije: ¿algo más?» |
| Shop | «Tu pedido» · «Todavía no has pedido nada» · «¡Lo lograste! Hiciste todo tu pedido en inglés.» |
| Doubt | «Agua se dice *water*.» |
| Graded question answered in Spanish | «Te entendí. ¿Lo intentas en inglés?» |
| Option not found | «No encontré esa respuesta. Dila otra vez o tócala.» |
| Summary | «¡Ya puedes pedir en inglés!» · «Toca una frase para oírla otra vez.» |

All of them go in `packages/i18n`. Frankie's sentences inside a lesson are content, not interface.

## Risks

- **Children's English is misunderstood by the device.** It is not known, and it may be worse than Spanish. The trial of X03 (task 1) should include short English answers. Meanwhile: rules that look for meaning, the switch, tapping, and never blaming the student (R13).
- **The recognizer in English writes nonsense when the child speaks Spanish,** and the other way round. R11 only helps if the text arrives in Spanish. The switch is one tap, and Frankie names it when he does not understand (R35); listening in both at once is not available on the device.
- **A child mixes both languages in one sentence** («quiero *a juice*»). In writing the rules understand it. By voice, the part in the other language may be lost. It has not been tried: the mockup was only tested in English with a fake recognizer. The trial of X03 should include these sentences. If they fail often, the class should ask for one language at each step more clearly.
- **The rules sound mechanical.** The accepted ways of saying something are data that can grow. What the rules do not understand is counted, without its text (R34).
- **An older app receives an activity.** Its schema is closed, so the event would fail. The server must know that the app supports it, or the class must have a version without activities. To be agreed with Developer B before the contract is merged.
- **The scene is fun and nothing is learnt.** That is why the question after it asks for a phrase of the student's own, and why an English teacher should review the topic.
