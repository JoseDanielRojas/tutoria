# X02 Learning tiers: live classes with an allowance, prebuilt content for the rest

Status: Draft
Owner: Developer A (Errol) for the app and this proposal · Developer B (José) for the backend parts · Reviewers: both developers; Jose approves (money, pedagogy, privacy)
Scope refs: ALCANCE §3 (M5, M6), §6, §7, §10 · System spec refs: BE-TUT-01..05, BE-ENG-10..18, BE-GRD-01..07, BE-AI-01..04, BE-ADM-05, BE-SAF-01, DB-12, DB-20, FE-SES-01..11, FE-ANS-01..03
Related: M05 (session), M05b (dictation), M06 (assessments), X01 (Frankie), ADR 0002 (cloud voice)

> **Slice:** this spec decides **when TutorIA pays for new AI output and when it reuses content that already exists**. It defines three tiers, the monthly allowance of live classes, the shared question bank and the guided class. The spoken conversation itself (microphone, turn-taking, interruptions, the guardian's permission for voice) is a separate spec, **X03**.

---

## Problem and goal

A class with Frankie should feel like a call with a real tutor. That is also the most expensive thing the product does: today the AI writes every turn of every class, and every assessment without unused questions is generated again for each student. If a student used Frankie that way every day, the family's AI budget (USD 20 a month by default) could run out before the month ends.

**Goal:** keep the one-to-one class as the special moment, limited per month, and build everyday study on content that is made once, checked, and reused by many students.

**Success:**
- a student can study every day of the month without reaching a dead end, even with no live classes left;
- the second student who studies a topic costs a small part of what the first one cost;
- no family's data reaches another family;
- the cost per active student is known from measurements, and the limits can be changed without a deploy.

## The three tiers

| Tier | What the student gets | When the AI is called |
|---|---|---|
| **1. Practice** | Practices and mock exams from the question bank | To grade open answers, or when the bank has no question left |
| **2. Guided class** | Frankie explains with prebuilt lessons, gives examples, asks questions and reacts to the answers | For the student's own doubts and open answers, or when a lesson block is missing |
| **3. Live class** | The one-to-one conversation with Frankie, spoken or written | Every turn |

A class counts as **live** because the AI writes every turn, not because it is spoken. A written class of that kind costs an estimated 45-60 % of a spoken one, so it uses the same allowance.

## Users and scenarios

1. **Guided class.** Sofía (4.º grado) taps «Empezar clase» on «Fracciones». Frankie explains with an example («Imagina una pizza en cuatro pedazos…») and invites her: «¿Qué parte te comiste?». She answers. Nothing was generated for her: another student used the same lesson last week.
2. **A doubt.** She writes «¿y si la pizza tiene 8 pedazos?». Frankie answers that doubt with the AI and the lesson continues.
3. **Going live.** She fails twice and taps «Hablar con Frankie en vivo». The class goes on from the same pillar, now as a conversation. Her guardian's panel shows 5 of 8 live classes left.
4. **No live classes left.** On the 24th Mateo has used his 8. The live option says when they come back. He takes a guided class and a practice as usual.
5. **Practice from the bank.** Mateo asks for a practice on equations. It opens at once: its 8 questions were already in the bank and he had not seen any of them.
6. **A bad question.** Mateo reports «La respuesta está mal». After reports from three families, the question stops being served and waits for review.
7. **A new topic.** A student studies a topic with few questions. The AI writes the missing ones from the official objective; they are used now and stay for the next student.
8. **A topic outside the official curriculum.** A school teaches something the curriculum does not have. The student's questions are generated only for that student, as today.

## Requirements

### Tiers

| ID | Requirement (EARS) | Priority |
|---|---|---|
| X02-R01 | Every class shall have a mode, `guided` or `live`. A class is `live` when the AI writes each tutor turn, whether the student speaks or writes. | Must |
| X02-R02 | «Empezar clase» shall start a guided class. The live class shall be a separate, explicit choice that shows how many are left this month. | Must |
| X02-R03 | In tiers 1 and 2 the server shall serve existing content first, and call the AI only to: grade an answer that rules cannot grade, answer a student's doubt, fill missing content (X02-R16, X02-R21), and screen text for safety. | Must |
| X02-R04 | Every AI call shall be recorded in `ai_usage` with its tier, so the cost per tier and per active student can be measured. | Must |

### Live class allowance

| ID | Requirement (EARS) | Priority |
|---|---|---|
| X02-R05 | Each student shall have a monthly allowance of live classes from `app_settings.tiers.liveClassesPerMonth` (proposed: 8). An admin can set a different number for a family. The month is the calendar month in the family's timezone; unused classes do not carry over. | Must |
| X02-R06 | A live class shall count once, when the student sends their third turn in live mode (the automatic `start` turn is not one of them). Leaving earlier, reconnecting, or resuming it (also on another device or in the next month) shall not count again. | Must |
| X02-R07 | The allowance shall be checked only when a live class starts. The system shall never cut a class because the allowance or the budget ran out while it was open. | Must |
| X02-R08 | A live class shall have a target length by level (`app_settings.tutor.sessionMinutes`, BE-ENG-17), measured as active time. When it is reached, Frankie finishes the current pillar and closes; the remaining pillars continue as a guided class. | Must |
| X02-R09 | When no live classes are left, the live option shall say so calmly with the date they come back, and offer the guided class. The student shall never see prices, purchase offers or messages that push them to ask for more. | Must |
| X02-R10 | The guardian shall see the live classes used and left per student. | Must |
| X02-R11 | When the family's AI budget is used up (BE-AI-04), new live classes shall be refused, while guided classes and practices keep working with prebuilt content. What would need the AI says so calmly, and an open answer is kept to be graded later. | Must |
| X02-R12 | Two devices starting a live class at the same time shall never use more than the allowance. | Must |

### Guided class

| ID | Requirement (EARS) | Priority |
|---|---|---|
| X02-R13 | The guided class shall use the same engine, steps, screen and SSE events as the live class (BE-ENG-10..18, M05). Only the source of the content changes: a **lesson block** chosen by objective, step, approach and difficulty instead of an AI turn. | Must |
| X02-R14 | Each explanation block shall include a concrete example and end by inviting the student to take part. The student can answer by tapping, writing or dictating (M05b). | Must |
| X02-R15 | A student's own doubt shall be answered by the AI, up to `app_settings.tiers.guidedDoubtsPerClass` (proposed: 5) per class. After that Frankie offers a hint, another example or, if any are left, a live class. The help buttons use prebuilt content and do not count as doubts. | Must |
| X02-R16 | When a lesson block is missing, the AI shall write it from the official objective only (X02-R20), serve it, and keep it as a candidate for other students. | Must |
| X02-R17 | A lesson block shall never contain the student's name or any personal data. The app may greet the student by name on screen; shared audio never says it. | Must |
| X02-R18 | «Hablar con Frankie en vivo» inside a guided class shall continue the same class in live mode, keeping the pillars, the messages and the pending question. | Should |

### Shared bank

| ID | Requirement (EARS) | Priority |
|---|---|---|
| X02-R19 | The bank shall hold questions and lesson blocks that belong to an **official objective** (`template_objectives`) and to no family, with type, difficulty, language and status. | Must |
| X02-R20 | Bank content shall be generated only from official curriculum data: subject, grade, topic and objective. It shall never use a family's photos or extracted text, nor a student's answers, name, school, interests or mistakes. Content made from a family's data stays with that student and is never promoted to the bank. | Must |
| X02-R21 | For each question an assessment needs, the server shall look in this order: the student's own unused questions (BE-GRD-07), approved bank questions the student has not seen, candidate bank questions, and last a new question. A similar question after a mistake (BE-GRD-05) follows the same order. | Must |
| X02-R22 | When a bank question is given to a student, the server shall copy it into that student's `questions` and `question_keys`. Grading, access rules, export and deletion then work as they do today, and deleting a family never changes the bank. | Must |
| X02-R23 | Before any bank content is served, automatic checks shall confirm that it can be graded (BE-GRD-01), that its math is right (BE-GRD-02) and that it is safe and right for the age. Content that fails is never served. | Must |
| X02-R24 | Bank content shall be `candidate`, `approved` or `retired`. An admin can approve, correct or retire it. Correcting creates a new version; answers already given do not change. | Must |
| X02-R25 | The student and the guardian shall be able to report a question or a lesson with a fixed list of reasons (wrong answer, not clear, not my grade, something else) and no free text. | Must |
| X02-R26 | Content shall stop being served and wait for review when 3 different families report it, or when fewer than 15 % of at least 30 first answers are correct. Both numbers are settings. | Must |
| X02-R27 | Usage numbers of bank content (times served, answered, correct, reported) shall be stored without student or family ids. Reports keep the family id only to count different families, and are deleted with the family. | Must |
| X02-R28 | An admin shall be able to fill the bank in advance for chosen subjects and grades. The system shall show the estimated cost and wait for confirmation before it spends anything. | Should |
| X02-R29 | A topic that is not linked to an official objective shall work as today: its content is generated for that student only. | Must |
| X02-R30 | Editing an official topic shall keep the ids of the objectives that remain. An objective with bank content cannot be deleted, only retired. | Must |

### Safety and privacy

| ID | Requirement (EARS) | Priority |
|---|---|---|
| X02-R31 | Every free text from a student shall be screened (BE-SAF-01) in every tier, also when the answer comes from prebuilt content and when the budget is used up. | Must |
| X02-R32 | Answer keys of bank questions shall never leave the server before the student answers (BE-TUT-05, DB-12). | Must |
| X02-R33 | The system shall never log stems, answers, lesson text or report details; only ids, statuses, counts and reasons. | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| X02-AC01 | Given an objective with all its lesson blocks, when a student takes a guided class and answers with options, then no `tutor_turn` call is recorded in `ai_usage`. | integration |
| X02-AC02 | Given 1 live class left and two devices that start one at the same time, then one starts and the other gets `LIVE_CLASSES_EXHAUSTED`. | integration |
| X02-AC03 | Given a live class, when the student leaves after 2 turns, then nothing is counted; when they send the third turn, pause and resume on another device, then exactly one is counted. | integration |
| X02-AC04 | Given a student who uses their last live class, when the class goes on past that point or the budget reaches 100 %, then the class continues to its end. | integration |
| X02-AC05 | Given a family in `America/Costa_Rica` at 23:30 on January 31, then a live class counts for January; at 00:10 on February 1 the full allowance is available. | unit |
| X02-AC06 | Given a used-up budget, when the student starts a guided class or a practice with prebuilt content, then it works, and an answer that needs the AI is kept and graded later. | integration |
| X02-AC07 | Given two students of different families on the same official objective, when the second one asks for a practice, then approved bank questions are used and no question is generated. | integration |
| X02-AC08 | Given a student with interests, material and mistakes, when the bank lacks a question, then the request to the AI contains only official curriculum data. | unit (request snapshot) |
| X02-AC09 | Given a family that is deleted, then its copies and reports are gone and the bank content it used is unchanged. | RLS / integration |
| X02-AC10 | Given a guardian or a student token, then the bank tables cannot be read, and no response has an answer key before the answer. | RLS + contract test |
| X02-AC11 | Given 3 reports of one question from the same family, then it is still served; given reports from 3 families, then it is not. | integration |
| X02-AC12 | Given an official topic with bank content, when an admin corrects its title or adds an objective, then the bank content is still linked. | integration |
| X02-AC13 | Given no live classes left, then the live option shows the return date and the guided class, with no price and no purchase text. | component |
| X02-AC14 | Given a guided class where a student writes a message that signals distress, then the safety protocol runs as in a live class. | integration |
| X02-AC15 | Given a guided class on pillar 2 with a pending question, when the student goes live, then the pillars, messages and question are the same. | integration |

## Out of scope

- **X03, spoken live class:** open microphone, end-of-turn detection, interrupting Frankie, showing what was understood before grading, the guardian's voice permission, and the listening provider.
- Plans, prices, payments, and buying more live classes.
- Pre-recorded audio from a cloud voice until its provider is approved (see *Dependencies*). Until then lesson text is read with the device voice.
- Prebuilt content for topics outside the official curriculum.
- Example themes by student interests in bank content.

## Dependencies

- **The official curriculum must be loaded.** `template_topics` and `template_objectives` exist but are empty (`supabase/seed.sql` has no data). Without them there is nothing to share. This is content work: which grades and subjects, from which source, and who checks it.
- **Topics must be linked to official objectives.** The extraction job already proposes the link (BE-ING-07). The share of linked topics decides how much the bank saves, so it is measured from day one.
- **ADR 0002 (cloud voice).** ElevenLabs forbids products directed at people under 18 unless it approves them in writing ([policy](https://elevenlabs.io/use-policy), read 2026-12-23). The guardian's permission does not replace that approval. This also applies to pre-recorded audio.
- Backend PRs JoseDanielRojas/tutoria#15 (tutoring) and JoseDanielRojas/tutoria#16 (assessments).

## Open questions (Jose)

1. **Allowance** (money): are 8 live classes a month per student right for the pilot? Is it per student or per family?
2. **Budget** (money): does USD 20 per family stay, given that it covers all the family's students?
3. **What counts as live** (product): confirm that a written class with the AI in every turn uses the same allowance.
4. **Guided class first** (pedagogy): confirm that «Empezar clase» opens the guided class, and that prebuilt explanations are good enough for every level.
5. **Review** (pedagogy): who approves bank content, and may a candidate be used in a mock exam before a person has seen it? Proposed: yes in practice, no in mock exams.
6. **Shared tables** (privacy): the bank has no `family_id`, like `template_*`. CLAUDE.md asks every new table to have one, so this needs an explicit exception.
7. **Pilot content:** 3.º grado (chosen by Errol, 2026-12-23). Proposed subject and topics: Matemáticas, with numbers up to 100 000, multiplication and division (`pilot-curriculum.md`). Who is the teacher that reviews it?
8. **Exams:** should some live classes be kept for the days before an exam, or is a reminder enough?
