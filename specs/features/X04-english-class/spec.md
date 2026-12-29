# X04 English class

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José), Jose (approves, per specs/README.md)
Scope refs: ALCANCE §3 (tutor), §7 (session, question types), §10 (privacy, minors) · System spec refs: FE-SES-01, FE-SES-02, FE-ANS-01..04, BE-TUT-02, BE-TUT-05, BE-ENG-10..16, BE-GRD-01, BE-GRD-03, BE-SAF-01, BE-AI-06
Backend contract: `packages/contracts/src/tutoring` (exists). Changes requested in *Dependencies*
Design refs: `DESIGN.md`, `specs/features/X01-frankie-brand/`, English class mockup approved by Developer A on 2026-12-29 (local, to be shared with this spec)
Builds on: M05 (session, M05-R24), M05b (answers, M05b-R14), X02 (guided and live classes), X03 (spoken class, X03-R18)

> **Slice:** what a class needs so that English is **taught and used**, not only explained: two languages in one sentence, picture words, a phrase to repeat, a scene to play, and answers that are understood when they are short, incomplete or in Spanish. Listening, turns, permission and confirmation are X03. Who writes the content, and how many live classes there are, is X02.
>
> **This spec depends on X03, M05b and X02, which are not approved yet.** If a rule cited here changes there, this spec changes too.

---

## Problem and goal

Today a class in English is the same class as in any subject: Frankie explains, asks a question and grades it. A child can finish it knowing that *apple* means «manzana» without having ever asked for one. There is also no place for the most common thing a beginner does: answer with one word, leave half of the phrase out, or say it in Spanish.

**Success:** a third grader who starts without knowing the phrase orders something to eat in English in one class, by voice or in writing, and is never stuck for not knowing how to say something. An answer such as «juice, please» moves the conversation forward.

## Users and scenarios

1. **Picture words.** Sofía sees the soda. Frankie says *a sandwich, an apple, a cookie, a juice*, and each picture lights up as he says it. «¿Cuál es *the apple*?». She taps it, or says «la manzana».
2. **The phrase.** «Para pedir algo dices: *Can I have a juice, please?*». Under each piece she reads what it means. She taps «Despacio» and hears it slower.
3. **Half a phrase.** She says «juice, please». Frankie: «Te entendí: un jugo». He shows the piece that was missing and invites her to say it whole.
4. **In Spanish.** She says «quiero un jugo». Frankie understood her: he tells her how it is said in English and asks her to try.
5. **The game.** Frankie sells and she orders. She asks for two cookies, asks how much the juice is, says no to an apple, and pays. Her order and its total are on the whiteboard.
6. **A doubt in the middle.** «¿Cómo se dice agua?». «Agua se dice *water*». The order is still there.
7. **Not understanding Frankie.** He asks *Anything else?* and she taps «No entendí». «Te dije: ¿algo más?». It does not count against her.
8. **No English on the device.** Her tablet cannot listen in English without internet. She hears Frankie and answers in writing.

## Requirements

### Two languages

| ID | Requirement (EARS) | Priority |
|---|---|---|
| X04-R01 | The amount of English shall follow the level: **primary**, explanations in Spanish with short English phrases; **secondary**, practice and short instructions in English, grammar and meaning in Spanish; **advanced**, mostly English, with Spanish only to unblock. This is the existing rule of the tutor prompts. The interface stays in Spanish. | Must |
| X04-R02 | Every part in English shall be marked as such in the content (M05-R24), so that the app shows it in its own style, exposes its language to screen readers, and says it with an English voice. The style is never the only sign: English inside a Spanish sentence is also in a different weight or in quotes. | Must |
| X04-R03 | A sentence with both languages shall be said in order, each part with its own voice. If the device has no English voice, the notice of M05-R24 appears once and the class goes on. | Must |
| X04-R04 | Whenever Frankie speaks only in English, the content shall carry its meaning in Spanish. The app shows it when the student asks («No entendí»), not before. | Must |

### Practising without a grade

| ID | Requirement (EARS) | Priority |
|---|---|---|
| X04-R05 | A class in a language subject shall be able to include **activities**: practice that is not graded, inside the explanation or the guided practice. The first version has three: **words**, **phrase** and **scene**. A topic may use none, some or all. | Must |
| X04-R06 | **Words:** 3 to 8 words *(proposed)*, each with a picture when the app has one, its English and its meaning. The one being said is highlighted. The student points to one by tapping it or by saying it, in English or in Spanish. | Must |
| X04-R07 | **Phrase:** a model phrase in pieces, with the meaning under each piece, and the buttons «Escuchar» and «Despacio». When the student says it, the pieces that were understood are marked, and only the missing ones are pointed out. | Must |
| X04-R08 | **Scene:** a short conversation with a goal the student can reach, in a place they know. In the first version the scene is a **shop**: Frankie sells and the student asks, changes the order, asks prices, accepts or refuses an offer, and pays. The whiteboard shows what they have ordered and the total. | Must |
| X04-R09 | Quantities, prices and totals of a scene shall be calculated by code, never by the model. | Must |
| X04-R10 | **Meaning counts, not form.** In an activity, an answer shall be accepted when its meaning is understood: one word, an incomplete phrase, a phrase with mistakes, or Spanish. Frankie shows the full phrase as something to use next time. He never says that it is wrong. | Must |
| X04-R11 | An answer **in Spanish** shall be understood and said back in English («Te entendí. En inglés se dice así: …»). In a phrase, Frankie invites the student to try it. In a scene, the scene moves on. | Must |
| X04-R12 | After 2 tries at a phrase *(proposed)* the class shall move on, whatever the result. In a scene, there is no limit of turns, and the student can end it at any time. | Must |
| X04-R13 | When an answer is not understood, Frankie shall ask again the first time and give a hint the second. The third time, words and phrases move on, and a scene keeps offering hints. Not understanding is presented as Frankie's difficulty, not as the student's mistake. | Must |
| X04-R14 | «No» shall be read in its context: refusing an offer does not end the order. Asking whether there is something («Do you have cookies?») does not order it. | Must |
| X04-R15 | What happens in an activity shall not change mastery, the difficulty, the hints used or the frustration counters. When the activity ends, the class goes on to a question, and that one counts. | Must |

### Doubts and help

| ID | Requirement (EARS) | Priority |
|---|---|---|
| X04-R16 | «¿Cómo se dice…?», «¿qué significa…?» and the same questions in English shall be answered at any moment of an activity, without losing it. A word that is in the content of the topic is answered from there, and does not count as a doubt of X02-R15. | Must |
| X04-R17 | When the doubt is about the answer to a waiting **graded** question, Frankie shall give a hint and not the word (BE-TUT-05). The server decides, because the app does not know the answer. | Must |
| X04-R18 | In a language subject, the help bar shall be **«No entendí» · «Una pista» · «Más despacio» · «Repetir»**. The first «No entendí» after a message with English shows and says its meaning in Spanish (R04), sends nothing and does not count as a failed check. If the student taps it again, or the message has no English, the `help` turn of M05-R10 is sent. | Must |
| X04-R19 | «Más despacio» shall repeat the last message at a slower speed, only that time. | Must |

### Questions and grading

| ID | Requirement (EARS) | Priority |
|---|---|---|
| X04-R20 | Each question shall say the language of its answer (`language`, requested in M05b). The «ES · EN» switch starts in that language, and the student can change it for that answer. While speaking, the device listens **only** in the language of the switch (X03-R18). | Must |
| X04-R21 | In questions with options, each option in English shall have its own button to hear it. Hearing an option does not choose it, and if one is already chosen, it is not sent while another is being heard (X03-R30). | Must |
| X04-R22 | A spoken answer shall be matched to an option in this order: the whole option; a part that is in only one; one option inside a longer sentence. If more than one matches, none is chosen (X03-R13). The chosen option is sent by itself after a moment to correct it (X03-R30). If the sentence has a «no» or a "not" that is not part of the option, the app asks first (X03-R31). | Must |
| X04-R23 | When a graded answer in English is checked, capitals, final punctuation, the kind of apostrophe, and contractions («I'd like» / «I would like») shall not make it wrong. When it was spoken, spelling shall not either. | Must |
| X04-R24 | When a graded question asks for English and the answer is in Spanish, it shall not be graded the first time: Frankie says that he understood, asks for it in English and offers a hint, **without translating it**. The second time it is graded. | Must |
| X04-R25 | **Pronunciation is not graded or commented on**, and the start screen says so. The app never says that something was pronounced badly: if it is not understood, R13 applies. | Must |

### The class around it

| ID | Requirement (EARS) | Priority |
|---|---|---|
| X04-R26 | The start screen shall say, besides what X03-R01 asks: «Tu pronunciación no lleva nota» and what to do when they do not know how to say something. If the class can be spoken: «Si no sabes cómo decir algo, toca ES y dilo en español. Frankie te ayuda.» If it can only be written: «Si no sabes cómo decir algo, escríbelo en español y Frankie te ayuda.» | Must |
| X04-R27 | When the device cannot listen in English by itself (X03-R19), «Hablar» shall be disabled with its sentence, Frankie shall still sound, and the class works in writing. If English only has to be downloaded, X03-R19 says how it is offered. | Must |
| X04-R28 | Pausing, changing between speaking and writing, a card, or closing the app shall keep the activity as it was: the student comes back to the same order. | Must |
| X04-R29 | The summary shall show up to 3 phrases of the class, with their meaning, that can be heard again. | Must |
| X04-R30 | A lesson about introducing oneself shall be practised with an **invented character**. Frankie never asks the student for their real surname, age, address, school or telephone number, in any language. | Must |
| X04-R31 | Everything the student says or writes in an activity shall go through the same safety check as in the rest of the class (BE-SAF-01, X02-R31), in English and in Spanish. | Must |
| X04-R32 | Activities shall work in guided and in live classes. In a guided class they shall not need the AI except when an answer is not understood by the rules. | Must |
| X04-R33 | **Accessibility:** pictures have their name; the highlighted word is also announced; the order and the total are read as text; everything that can be said can be tapped or written; the sizes and Reduce Motion rules of X03-R27 apply. | Must |
| X04-R34 | The app and the server shall not log what was said, the words asked about, the order, or the content of the activity. Only ids, the kind of activity, counts and durations. | Must |
| X04-R35 | **Offering the other language.** When a **spoken** answer in an activity is not understood the first time (R13), Frankie shall also say how to change the language: listening in English, «Si me hablaste en español, toca ES y dímelo otra vez.»; listening in Spanish, «Si me hablaste en inglés, toca EN y dímelo otra vez.» The app does not change the switch by itself, and does not say it in writing or in a graded question (R24). | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| X04-AC01 | Given «Para pedir dices *a juice*.» with its mark, then two parts are said in order, the second with the English voice, and the second has the English language for screen readers. | unit + component (fake voice) |
| X04-AC02 | Given four picture words, when the student says «la manzana», says «apple» or taps the picture, then the result is the same. | unit + component |
| X04-AC03 | Given the phrase «Can I have a juice, please?», when «juice, please» arrives, then it is accepted, the first piece is shown as missing, and no text says that it is wrong. | unit + component |
| X04-AC04 | Given the same phrase, when «quiero un jugo» arrives, then Frankie gives the phrase in English and invites the student to say it; given two tries, then the class moves on. | integration |
| X04-AC05 | Given a shop with cookies at ₡400 and juice at ₡600, when «two cookies and a juice» arrives, then the order has 2 and 1 and the total is ₡1 400; when «no juice» arrives, then the total is ₡800. | unit |
| X04-AC06 | Given an order with a juice and the offer «Do you want an apple?», when «no, thank you» arrives, then the juice is still there and the scene goes on; given «do you have cookies?», then no cookie is added. | unit |
| X04-AC07 | Given a scene with an order, when «¿cómo se dice agua?» arrives, then «water» is answered and the order is the same. | integration |
| X04-AC08 | Given a waiting graded question whose answer is «water», when the same doubt arrives, then the reply does not contain the word. | integration |
| X04-AC09 | Given «Anything else?», when «No entendí» is tapped once, then «¿Algo más?» is shown and no turn is sent; when it is tapped again, then `didnt_understand` is sent. | component |
| X04-AC10 | Given a scene answered with «A cookie please», «Two juices», «Yes» and «No», then the difficulty does not go down, no break is offered, and mastery does not change. | unit (engine) + integration |
| X04-AC11 | Given the key «that's», when «that’s» is written, then it is correct; given «I'd like», when «I would like» is written, then it is correct. | unit |
| X04-AC12 | Given a graded question that asks for English, when «quiero un jugo» is confirmed, then it is not graded and the reply does not contain the English answer; when it arrives in Spanish again, then it is graded. | integration |
| X04-AC13 | Given three options that start with «Can I have an apple», when that is heard, then none is chosen; given that only one contains it, then that one is chosen, and it is sent by itself after the moment of X03-R30. | unit + component |
| X04-AC14 | Given a device with no English recognizer, then «Hablar» is disabled with its sentence, Frankie sounds, and the class can be finished in writing. | component (mocked capability) |
| X04-AC15 | Given a scene with two things ordered, when the student pauses, closes the app and comes back, then the order and the last question are the same. | integration + component |
| X04-AC16 | Given a guided class where every answer is understood by the rules, then no tutor or grading call to the AI is recorded for the activity. | integration |
| X04-AC17 | Given an activity and a message that shows risk, in English or in Spanish, then `safety.notice` arrives and the activity stops. | integration + eval |
| X04-AC18 | Given a whole class with logging on, then no word of the student, of the order or of the content is in the logs or in Sentry. | unit (logger) |
| X04-AC19 | Given an activity listening in English, when something not understood is said, then Frankie asks again and names «ES», the switch does not move, and mastery does not change; when «ES» is tapped and «quiero un jugo» is said, then R11 applies. Given the same in writing, then the switch is not mentioned. | component (fake recognizer) |

## Out of scope

- Grading or training pronunciation, in any form (phase 2, #42 of 2026-12-15, point 13).
- Scenes other than a shop. Each new kind needs its own rules, and comes in its own spec.
- French and other languages. The marks and `language` leave room for them; the content, the voices and the tests do not exist.
- The interface in English.
- Free conversation with no goal. A student's own doubts are X02-R15.
- A course or placement test of English by levels (A1, A2...).

## Dependencies (Developer B)

Checked by reading `efbf3ed` (JoseDanielRojas/tutoria#81), and by running its grader and its lesson engine. Contract changes are reviewed by both developers; `design.md` proposes the shape.

- [ ] 1. **Language marks** in tutor text, stems, options and whiteboard, and `language` on questions. Already requested in M05 and M05b; without them this class cannot be built well, because the app would be guessing the language of single words.
- [ ] 2. **Activities:** a UI component, a turn input, a place to keep their state, and the engine leaving them out of its counters (R05 to R15). This is the largest piece.
- [ ] 3. **Short answers look like frustration, also when they are right.** «A juice please», «A cookie», «Yes», all three graded as correct, lower the difficulty from 2 to 1 and make the engine offer another activity (BE-ENG-16). Same request as X03 dependency 3; a class of English is where it happens most. Activities avoid it by R15, but the questions do not.
- [ ] 4. **Blanks are compared letter by letter.** «that's» against «that’s» (the apostrophe a phone types) and «I'd like» against «I would like» are graded as wrong. The key also accepts only one answer per blank. Requested: normalize apostrophes, and let the key hold several accepted answers.
- [ ] 5. **The grading prompt does not know that the answer is in another language.** It says nothing about spelling, Spanish answers or dictation (R23, R24). It needs the subject, the language and `via`, with evals.
- [ ] 6. **«No entendí» counts as a failed check** (BE-ENG-13). R18 avoids it the first time without changing the engine, but the content must bring the meaning in Spanish (R04).
- [ ] 7. **Safety in English:** the pre-screen prompt has no cases in English. Requested: eval cases, before any child uses this class.
- [ ] 8. **Content:** the lesson blocks of X02 need to hold activities, and someone has to write and review the first topic.

Items 5, 7 and 8 need `pnpm evals` runs or generated content, which cost money: ask first.

## Decisions

- **English must actually be taught** (Developer A), and **the class mockup was approved by Developer A on 2026-12-29.** It covers one topic, «En la soda», with the part «Pedir algo de comer».
- **Activities go through the server,** although the mockup understands the answers in the page. If the device did it alone, what the child writes there would not go through the safety check (Developer A's call; see *Approaches*).
- **The product does not copy two things of the mockup.** There, one check question ends the part, and a second wrong answer brings the break card. In the product the engine decides both (BE-ENG-11 to 16). Its engine does not use questions with options to verify or in independent practice, so the question of the mockup belongs to the guided practice, and the student will also have to say or write a phrase of their own.
- **«Otro ejemplo» gives its place to «Más despacio»** in language subjects, so the bar keeps four buttons (Developer A's call). It can still be asked for by saying or writing it. This is an exception to FE-SES-02 and M05-R10, which name the four buttons: if it is approved, both get a note in the implementation PR.
- **Choosing an option sends it,** as in X03 (Developer A, 2026-12-29). Before, a spoken option was always confirmed.
- **Frankie names the switch when he does not understand** (Developer A's proposal, 2026-12-29). The first text of the start screen said only «dilo en español», but a device listening in English does not understand Spanish.

## Open questions (Jose)

1. **Pedagogy: does the scene count?** Proposed: no (R15). It is a place to try without risk, and the question that follows is what counts. The other option is to count it as guided practice.
2. **Pedagogy: Spanish.** Proposed: always accepted in activities, and one free try in graded questions (R24). Is that right also in secondary and advanced?
3. **Pedagogy: numbers** marked as *(proposed)*: 3 to 8 words, 2 tries, 3 phrases in the summary. And who reviews the first topic: ideally an English teacher of third grade.
4. **Privacy:** R30 forbids asking for real data when practising «My name is…» or «I live in…». The student may still say it. Is the current notice of personal data enough?
5. **Money:** in a guided class the rules answer most turns, and the AI only what they do not understand. Every free text also has its safety check, and a scene has many short turns. How many AI answers per activity do we accept? Proposed: 3, separate from the 5 doubts of X02-R15; after that, only hints.
6. **Content from the family's material:** when a photo of the English book is uploaded, should its words become an activity? Proposed: yes, only for that student (X02-R20, R29), in a later version.
