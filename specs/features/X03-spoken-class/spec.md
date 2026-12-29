# X03 Spoken class: frontend

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José), Jose (approves, per specs/README.md)
Scope refs: ALCANCE §3 (tutor), §7.4 (question types), §10 (privacy, minors) · System spec refs: FE-SES-01, FE-SES-02, FE-SES-03, FE-SES-11, FE-ANS-03, FE-X-03, BE-TUT-02, BE-TUT-05, BE-SAF-01, BE-ENG-16, BE-GRD-03
Backend contract: `POST /v1/sessions/:id/turns` in `packages/contracts/src/tutoring` (exists). Changes requested in *Dependencies*
Design refs: `DESIGN.md`, `specs/features/X01-frankie-brand/`, screens PDF shared with Developer B on 2026-12-28 (pages 8 and 9)
Builds on: M05 (session), M05b (dictation), M06 (assessments), X01 (animated Frankie), ADR 0002 (Frankie's cloud voice), X02 (guided and live classes)

> **Slice:** the student **talks** with Frankie as in a voice call, or writes, and changes whenever they want, in classes and in assessments. This spec covers listening, taking turns, interrupting, showing what was understood before grading, sending a chosen option without a button, and the guardian's permission. How many live classes there are, and when the AI writes, is X02. How Frankie's voice is produced is ADR 0002.

---

## Problem and goal

M05 lets a student write, dictate one answer and hear a message read aloud. Each is a button. Together they are a chat with sound, not a conversation: the child taps to dictate, taps to send, and waits for a text. A child who reads slowly, or who types slowly, gets the worst version.

**Success:** a second grader finishes an explanation and its questions without touching the keyboard, never needs a tap between one turn and the next, and can always correct what the app misheard before it is graded. A student who prefers to write gets the same class.

## Users and scenarios

1. **Like a call.** Sofía taps «Empezar clase», then «Hablar». Frankie explains with a football pitch, asks, and stops talking. She answers. He goes on. She has not touched the screen.
2. **Interrupting.** Frankie is explaining and Sofía taps him: «¿Y si la parto en ocho?». He stops at once, answers, and goes back to where they were.
3. **The bus.** She gets on a bus and taps «Escribir». It is the same class, at the same question. Later she taps the microphone and goes on talking.
4. **Misheard.** In a graded short answer the screen says «Escuché *seis*. ¿Es tu respuesta?». She said «tres». She says «no», repeats it, and only then is it graded.
5. **Practice.** Mateo does a practice by voice: he hears the question and its options, says «la be», sees B chosen, and it is sent by itself. He hears the result without tapping anything.
6. **No permission.** The guardian turned voice off. «Hablar» is disabled with one sentence, and the class works in writing.

## Requirements

| ID | Requirement (EARS) | Priority |
|---|---|---|
| X03-R01 | When a class or an assessment starts or is resumed, the app shall ask how the student wants to take part: **Hablar** or **Escribir**. Neither is presented as the better one. | Must |
| X03-R02 | The student shall be able to change between speaking and writing **at any moment**, with one tap, in the same class and at the same question. Nothing already said, answered or explained is lost or repeated. | Must |
| X03-R03 | Speaking or writing shall not change what is taught, the steps, the questions, the difficulty, the hints or the grading. Speaking works in guided and in live classes, and **does not use up a live class by itself** (X02). While speaking, everything on screen can still be tapped. | Must |
| X03-R04 | While speaking, the turn passes **without a tap**: Frankie finishes a question or an invitation, the microphone opens by itself (unless the student turned it off, R22), the student speaks, a pause ends their turn, and Frankie answers. | Must |
| X03-R05 | Frankie shall start speaking as soon as his first sentence is complete, without waiting for the whole message, and say the sentences in order. The sentence being said is shown under him, and the whole text stays in the conversation. | Must |
| X03-R06 | What is said shall be written to be heard: fractions, operations and symbols in words («un medio», not «1/2»), no Markdown, and tables or long formulas go to the whiteboard while Frankie talks about them. The screen keeps the written form. | Must |
| X03-R07 | While speaking, Frankie's turns shall be short: at most 3 sentences before the student is invited to take part *(proposed)*. Each explanation has a concrete example and ends with an invitation (X02-R14). | Must |
| X03-R08 | **End of turn:** the student's turn ends after a pause with no new words: 2.5 s in grades 1 to 3 and 1.5 s from grade 4 *(proposed, set by the trial)*. The wait is doubled, once, when the last word leaves the sentence open («porque», «y», «entonces»). Tapping the microphone ends the turn at once. | Must |
| X03-R09 | **Interrupting:** a tap on Frankie or on the microphone shall stop the voice at once and start listening. The rest of what he was going to say stays in the conversation as text. The new turn is sent when the server has finished the previous one, because it accepts one turn at a time. | Must |
| X03-R10 | Interrupting **by voice**, without a tap, shall be available only where the device keeps Frankie's voice out of the microphone (echo cancellation or headphones) and the trial shows it works. Everywhere else, the microphone is closed while Frankie speaks. | Should |
| X03-R11 | The student's words shall appear on screen as they are heard. In the conversation, they are sent when the turn ends, without asking for confirmation. | Must |
| X03-R12 | **What is heard is graded only after the student has seen it and could correct it.** With one option, R30 applies. In every other graded question the app shows and says what it understood and asks if that is the answer: the student confirms by voice or by tap, repeats it, or writes it, and an unconfirmed answer is never sent. | Must |
| X03-R13 | In questions with options, the app shall match what was said to one option, by its text or its letter, **only when exactly one matches**. Otherwise it asks again without naming or suggesting an option. This match is not grading, and the app does not know the right answer. | Must |
| X03-R14 | Speaking shall answer: one option, several options, true or false (and its reason), blanks, short answer and open answer. Ordering, matching, step-by-step procedures and photos are read aloud and answered by touch, keypad or camera (M05b), and one sentence says so. | Must |
| X03-R15 | **Assessments:** in practice and mock exams the question and its options are read when they open, and the answer is spoken: sent as R30 says, or confirmed (R12). Frankie is not shown and gives no help or hint, as in M06. In a timed mock exam, reading aloud does not stop the clock: the start screen says so, and the student can skip the reading. | Must |
| X03-R16 | These phrases, said **alone**, shall do what their button does: «no entendí», «una pista», «otro ejemplo», «repite» and «pausa». With a graded question waiting, «no sé» asks for a hint in class, like the button, and is never sent as the answer nor counted as a mistake. In assessments only «repite» and «pausa» work. | Must |
| X03-R17 | **Silence and noise:** after 12 s without a word, the app says in writing that there is no hurry; after 60 s it closes the microphone and waits for a tap. If it does not understand twice in a row, it offers to repeat or to write. A sound that gives no words, such as a very short «seis», counts as **not understood**, not as silence: the app says at once that it was too short and asks for it again, and nothing is sent. It does not extend the 60 s, so background noise cannot keep the microphone open. Silence is never sent, graded, or reported as inactivity. | Must |
| X03-R18 | **English:** the app shall listen in the language of the answer, with the «ES · EN» switch of M05b-R14, and Frankie says each language with its own voice (M05-R24). The device listens in **one language at a time**: moving the switch while the microphone is open starts listening again in the other one. Pronunciation is not graded. | Must |
| X03-R19 | **Listening happens only on the device** (M05b-R08): the student's audio is never sent to TutorIA, Apple, Google or anyone else, and is never recorded or saved. Where the device cannot listen this way in the language needed, «Hablar» is disabled, one sentence says why, and writing works. If the language only has to be downloaded, the start screen names it and offers a button. The download never starts by itself. | Must |
| X03-R20 | **Guardian's permission:** speaking is available only when the student's guardian allows it. If the value is missing or cannot be read, speaking is off. When the guardian turns it off, it takes effect the next time the class opens or gets focus. The student sees a calm sentence and can write. | Must |
| X03-R21 | The app shall ask for the device's microphone permission only after the student taps «Hablar», with one sentence before it. If it is denied, the app does not ask again and again: it explains that the guardian can turn it on, and goes on in writing. | Must |
| X03-R22 | **When the microphone is open is always visible**, with an icon and words, not only with color. It closes when the student mutes or pauses, leaves the class, locks the device, gets a call or opens another app, and when a break, care or summary card appears. It never opens by itself on return: the student taps. **Once the student turns it off, it stays off** through the next questions, help and changes of language, until they tap it or choose «Hablar» again. Meanwhile the class goes on and can be answered by touch. | Must |
| X03-R23 | What the student says goes through the same safety check as what they write (BE-SAF-01). When a `safety.notice` arrives, Frankie stops talking, the microphone closes and the M05 card appears. The card is **not** read aloud unless the student asks, because other people may be near. | Must |
| X03-R24 | Frankie's voice follows ADR 0002: the cloud voice where allowed, the device voice otherwise, never both in one message. If no voice can sound, the class goes on with the text on screen, and the microphone still works. «Sonido» silences Frankie without leaving the spoken mode. | Must |
| X03-R25 | **Waiting:** from the end of the student's turn to Frankie's first sound, the target is 2.5 s or less in half of the turns and 5 s or less in 9 of 10 *(proposed, measured in the trial)*. While waiting, Frankie is seen thinking. The app does not invent filler phrases. | Must |
| X03-R26 | **Failures:** without connection the microphone closes and the app says that Frankie cannot hear, and that the class is saved. A failed turn is retried with the same `clientTurnId`, without asking the student to say it again and without repeating what Frankie already said. The budget message of M05 is kept. | Must |
| X03-R27 | **Accessibility:** the text of what Frankie says is always on screen and cannot be turned off while speaking. Everything that can be said can also be tapped or written. With a screen reader on, the microphone opens only with a tap, so it does not hear the reader. Targets ≥ 44 pt / 48 dp, the three font steps, and Reduce Motion (X01-R19). | Must |
| X03-R28 | Frankie's state shall follow the conversation (X01-R11): explaining while he talks, listening while the microphone is open, thinking while waiting. His mouth moves only while his voice sounds (X01-R18). He is not shown while a check question is waiting. | Must |
| X03-R29 | The app shall not log or send to Sentry what was heard, partial words, options or audio. Only the session id, the phase, durations and counts (turns, interruptions, not understood, corrected answers). | Must |
| X03-R30 | **Choosing is answering.** In a question with **one** option to choose, in classes and in practice, the chosen option shall be sent by itself, with no «Enviar», whether it was tapped, said or written. First there is a moment to correct it: 0.7 s when it was tapped or written and 1.8 s when it was said *(proposed, set by the trial)*, with «Escuché *dos sextos*. Si no era esa, toca otra.». Another option starts the moment again, «no» clears the choice, and «sí» sends it at once. The moment does not run while the student is talking, a voice is sounding, a dialog is open or the app is not visible. | Must |
| X03-R31 | **When in doubt, ask.** The option shall not be sent by itself when the sentence that was heard has a «no» («no es cuatro sextos»), or when something that is not understood is heard during the moment of R30. The app asks «¿Es tu respuesta?» and shows «Enviar». The same happens with a screen reader on, because a time limit is not fair there. | Must |
| X03-R32 | The button stays where the app cannot know that the student has finished: several options, true or false with its reason, blanks, ordering, matching, steps, short and open answers, and photos. In a **mock exam** the chosen option is saved but the exam does not move on by itself, because answers can be changed until it is handed in (M06-R06). | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| X03-AC01 | Given a class, when the student chooses «Hablar», then Frankie speaks, the microphone opens after his question with no tap, and after their pause the turn is sent with what was heard. | component (fake recognizer and voice) |
| X03-AC02 | Given a spoken class at its third question, when the student taps «Escribir» and later the microphone, then the question, the conversation and the progress are the same, and no turn is repeated. | component |
| X03-AC03 | Given a streamed message of three sentences, when the first is complete, then it is spoken before the message ends; and the three are said in order. | unit + component |
| X03-AC04 | Given «$\frac{1}{2} \times 3$», then the voice gets «un medio por tres», and the screen shows the fraction. | unit |
| X03-AC05 | Given a second grader and a fifth grader, then their turns end after different pauses; given «es el mismo porque», then the wait is doubled only once. | unit |
| X03-AC06 | Given Frankie is speaking and the server is still sending, when the student taps him and talks, then the voice stops, his full text stays, and the new turn is sent only after `turn.completed`. | component (recorded SSE) |
| X03-AC07 | Given a graded short answer, when «seis» is heard, then nothing is sent until the student confirms; when they say «no» and then «tres», then only «tres» is sent. | component |
| X03-AC08 | Given the options 2/6, 4/6 and 3/4, when «cuatro sextos» or «la be» is heard, then B is chosen; when «sextos» is heard, then none is chosen and no option is named. | unit + component |
| X03-AC09 | Given a practice by voice, then the question is read, Frankie and the help buttons are not on screen, and «una pista» does nothing. | component |
| X03-AC10 | Given «no entendí» alone, then the `help` turn is sent; given «no entendí por qué son seis», then it is sent as a message; given «no sé» with a graded question, then the `hint` help is sent and no answer is sent. | unit + component |
| X03-AC11 | Given 60 s of silence, then the microphone is closed, no turn was sent, and one tap opens it again. | component (fake timers) |
| X03-AC12 | Given a device that cannot listen on its own in Spanish, or a guardian who has not allowed it, or a value that does not arrive, then «Hablar» is disabled with its sentence, and the class works in writing. | component (mocked capability) |
| X03-AC13 | Given the microphone is open, when the app goes to the background, a call arrives or a card appears, then the recognizer is stopped; on return it stays closed until a tap. | component + manual on devices |
| X03-AC14 | Given a spoken turn that ends in `safety.notice`, then the voice stops, the microphone is closed, and the card is on screen and is not read aloud. | component (recorded SSE) |
| X03-AC15 | Given the connection is lost while waiting, when the student taps «Reintentar», then the same `clientTurnId` is sent and no sentence is spoken twice. | component (recorded SSE) |
| X03-AC16 | Given a question in an English topic, then the app listens in English, and the switch changes it for that answer. | component |
| X03-AC17 | Given a screen reader, then every phase is announced with words, and the microphone does not open by itself. | component (a11y) + manual |
| X03-AC18 | Given a whole spoken class with logging on, then no word that was heard is in the logs or in Sentry, and no audio file is on the device. | unit (logger) + manual |
| X03-AC19 | Given the device trial of task 1, then the time to Frankie's first sound, the wrong turn ends and the misheard answers are written in `design.md`, and Jose decides with them. | manual (report) |
| X03-AC20 | Given a question with one option to choose, when B is tapped, then nothing is sent before 0.7 s, B is sent once with no other tap, and «Enviar» is not on screen; when A is tapped and then B within that time, then only B is sent. | component (fake timers) |
| X03-AC21 | Given «cuatro sextos» was heard and B is chosen, then it is sent after 1.8 s; when «no» is heard before, then nothing is sent and no option is chosen; when «sí» is heard, then it is sent at once. | component (fake timers and recognizer) |
| X03-AC22 | Given «no es cuatro sextos», or something not understood after a choice, or a screen reader on, then nothing is sent until the student confirms, and «Enviar» is shown. | component |
| X03-AC23 | Given a question with several options, then «Enviar» is shown and nothing is sent by itself; given a mock exam, when an option is chosen, then it is saved and the same question stays on screen. | component |
| X03-AC24 | Given the student turned the microphone off, when Frankie speaks again and asks the next question, then it is still off and the device's microphone is released; when they tap it, then it listens. | component (fake recognizer) |
| X03-AC25 | Given a sound that gives no words, then nothing is sent and the app asks to repeat it; when it happens again, then it offers to write; when there is only noise for 60 s, then the microphone is closed. Given that the sound comes after an option was chosen, then R31 applies. | component (fake recognizer) |
| X03-AC26 | Given a language that can be downloaded, then «Hablar» is disabled and nothing is downloaded until the button is tapped; when it ends well, then «Hablar» is enabled. | component (mocked capability) |

## Out of scope

- How many live classes there are, when the AI writes, and prices (X02).
- Making Frankie's voice, its cost and its provider (ADR 0002).
- Listening in the cloud, and voice-to-voice models. See *Approaches* in `design.md`; it needs Jose's decision on privacy.
- Pronunciation practice (phase 2, #42 of 2026-12-15, point 13).
- Recognizing who is talking, or how the child feels, from their voice. Not now and not later without a decision.
- Calls between people, and Frankie starting a conversation by himself.

## Dependencies (Developer B)

Checked by reading JoseDanielRojas/tutoria#81 (`efbf3ed`). Contract changes are reviewed by both developers; `design.md` proposes the shape. None blocks the trial (task 1).

- [ ] 1. **Numbers said in words are graded as wrong.** With the key `4`, the answer «cuatro» scores 0; also «un medio» for `1/2`, «3 sextos» for `3/6` and «es 4» for `4` (run against the grader of `efbf3ed`). It also affects a child who types the word today. Requested: when the key is mathematical, read number words before comparing.
- [ ] 2. **A doubt is taken as the answer.** While a short, open or procedure question is waiting, the server takes any `text` as its answer. Someone who asks «¿qué es un octavo?» aloud would be graded on it. Requested: a way to mark the text as a message. Until then, with those questions the app offers only the help buttons.
- [ ] 3. **Short answers look like frustration.** Three messages in a row under 15 characters, each shorter than the one before, lower the difficulty and offer a break, **even when all three are right** (BE-ENG-16, with its own test). Spoken answers are short: «es el mismo», «cuatro», «sí». Requested: do not count the length when `via` is `dictation`, or when the answer was right. This is pedagogy, so Jose decides.
- [ ] 4. **The tutor does not know that it is being heard.** For R06 and R07 the turn needs to say so. Requested: an optional field in the turn, and its prompt with evals (they cost money).
- [ ] 5. **The guardian's permission** (R20): a value per student that the guardian can change and the student can read.
- [ ] 6. **Cloud voice by sentence.** ADR 0002 asks for the voice of a whole message, once it is finished. In a conversation that adds the time of writing it all to the wait. Requested: be able to ask for it by sentence. Until then, R05 works with the device voice.
- [ ] 7. Language of each question (already requested in M05b).

## Decisions

- **The student chooses to speak or write, in explanations and in assessments, and the class must feel like a call** (Developer A, 2026-12-23). The screens were approved by Developer A in 2026-12.
- **Listening stays on the device** (product decision, 2026-12-14, M05b). This spec keeps it.
- **Choosing an option sends it** (Developer A, 2026-12-29, after trying the class mockup with their voice): once an option is chosen, it should go to Frankie for review. It replaces the earlier rule of always confirming a spoken option. The moment to correct it, asking when there is a «no», and keeping the button in the mock exam are proposals of this spec.
- **This changes «Enviar» of FE-ANS-01 and M05-R12** for questions with one option to choose. If it is approved, both get a note in the implementation PR.
- **Confirm the rest of what is graded.** Confirming every sentence would break the conversation; confirming nothing in short and open answers would grade the recognizer instead of the child (Developer A's call).
- **The microphone is closed while Frankie speaks, and a tap interrupts him,** until the trial shows that voice works too. If the app heard Frankie's own voice, it would answer itself (Developer A's call).
- **The microphone stays off once it is turned off, and a sound with no words is asked again** (Developer A's proposals, 2026-12-29, after making the mockups listen). Before, the microphone opened again at the next question.
- **The care card is not read aloud** (Developer A's call, to be checked with question 5).

## Open questions (Jose)

1. **Privacy: where does the guardian allow it?** Proposed: approving the child's profile also allows speaking, the consent text says it in plain words, and there is a switch per student to turn it off. With listening on the device no audio leaves it, but the words do reach the AI, as written ones do. Families who have already accepted would need to see the new text.
2. **Privacy: if the trial shows that devices do not understand children well enough,** do we stay with writing on those devices, or do we study listening in the cloud? The second means that a child's voice leaves the device, and changes the decision of 2026-12-14.
3. **Pedagogy:** the pauses of R08, the 3 sentences of R07, the 60 s of R17, and dependency 3. Also the moment of R30: a child who does not correct it in time is graded on what was chosen or heard. Is it long enough in grades 1 to 3?
4. **Money:** none new in this spec. Speaking makes more turns than writing; the estimates and the allowance are in X02 and wait for its answer. The provider's rule on products for minors is a dependency of ADR 0002 and X02, and is still open: a guardian's permission does not replace it.
5. **Safety:** should the care card stay silent by default? To be asked to the child-protection professional together with #17.
6. **Trial with children:** proposed: first only adults of the team; then a few children with their guardians present and in agreement, with nothing recorded. Who approves it?
