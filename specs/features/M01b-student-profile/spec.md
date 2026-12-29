# M01b Student's own profile: frontend

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José), Jose (approves, per specs/README.md)
Scope refs: ALCANCE §3 (M1 Cuentas), §10 (privacy, minors) · System spec refs: FE-NAV-02, FE-NAV-04, FE-X-05, FE-SES-11, X01-R10, M01-R05, M05-R20
Backend contract: `StudentMe` in `packages/contracts/src/m1` (exists); the student cannot change anything yet (see *Dependencies*)
Design refs: `DESIGN.md`, `specs/features/X01-frankie-brand/`, screens PDF shared with Developer B on 2026-12-28 (page 10)
Builds on: M01 (student mode, animals, interests), X01 (the two Frankies), M05 (read-aloud)

> **Slice:** the student's **Mi perfil**, opened from their animal in Hoy: choose their animal, their Frankie and what they like, turn read-aloud on or off, read what Frankie knows about them, and change profile. The guardian's «Mi perfil» (M10) and the notices are not here.

---

## Problem and goal

X01 says a student can change their Frankie «from their profile», but no spec describes that profile, and the server lets only the guardian change a student. Children also have no place, in words they understand, that tells them what is saved about them and who sees it.

**Success:** a child makes Frankie feel like theirs in a few taps, without an adult and without being able to break anything, and can say who sees their classes.

## Users and scenarios

1. **Her Frankie.** Sofía taps her toucan in Hoy, picks Frankie Dinámico and goes back. He is the one who greets her.
2. **What she likes.** She adds «El espacio» and removes «Animales». Frankie uses it in new examples, and the drawings of her topics change too.
3. **Listening.** Mateo is in second grade: read-aloud is already on. He turns it off in his profile, and it is also off in class.
4. **What Frankie knows.** Sofía reads that her guardian can see her classes, and that she can ask to have something deleted.
5. **A shared tablet.** Mateo taps «Cambiar de perfil» and Sofía enters with her animal. She sees nothing of his.

## Requirements

| ID | Requirement (EARS) | Priority |
|---|---|---|
| M01b-R01 | In student mode, Hoy shall show the student's animal as a button that opens **Mi perfil**. It takes the place of the lock proposed in JoseDanielRojas/tutoria#76 *(asked in #42, B8)*. Mi perfil is not a tab, and it does not open during a class or an assessment. | Must |
| M01b-R02 | Mi perfil shall show the animal, the name and the grade, and let the student change **four things only**: their animal, their interests, their Frankie and read-aloud. Name, birth date, grade, school, PIN and study hours are the guardian's, and the screen says so in one sentence. | Must |
| M01b-R03 | **Animal:** one of the fixed illustrated set (`AVATAR_IDS`). No photo, upload or camera. | Must |
| M01b-R04 | **Interests:** 1 to 3 of `INTEREST_IDS`. With 3 chosen, the others are disabled and the screen says to remove one first; the last one cannot be removed. The student cannot type free text. If the guardian wrote an extra interest (`interestOther`), the app never changes or deletes it. | Must |
| M01b-R05 | The interests screen shall say, before any change, that Frankie uses them in examples **and that the drawings of the topics change too**, because covers are chosen from the interests (X01-R06). After a change, covers are redrawn everywhere, including the album (M07b). | Must |
| M01b-R06 | **Frankie:** `friendly` or `dynamic`, with the `TutorStylePicker` of X01. The rules of X01-R10 apply: it never changes progress, plan, hints, difficulty or grading. | Must |
| M01b-R07 | **Read-aloud** shall be one single setting per student. On: Frankie reads screen titles when they open (FE-X-05) and his messages in class (M05-R20). It is the same value as the switch in class and the one the guardian sees. If nobody has chosen, it is on for grades 1 to 3 and off for the rest (FE-SES-11). | Must |
| M01b-R08 | Each change shall be saved when it is made, with no «Guardar» button, and confirmed with «Guardado». If it fails, the previous value returns with one sentence. Quick taps are sent in order, and the last one wins. | Must |
| M01b-R09 | **What Frankie knows about you:** a read-only screen in a child's words: what is saved, who sees it, how to have something deleted (ask the guardian), and what is better not to tell. Its text is approved by Jose, matches the privacy policy, and is the same for every student. | Must |
| M01b-R10 | **Change profile** shall always open the profile picker, also with a single student without a lock (where M01-R26 skips it on start), because the way back to the guardian is there. It shall stop any reading, end the student session on the device and clear that student's data from memory and cache. | Must |
| M01b-R11 | A change made by the guardian shall appear when Mi perfil or Hoy gets focus. Both sides edit the same values; the last change stays. | Must |
| M01b-R12 | Offline: the profile is shown with the last data and the changes are disabled, with one sentence. «Lo que Frankie sabe de ti» and «Cambiar de perfil» still work; the picker applies its own offline rules. | Must |
| M01b-R13 | Accessibility: animals and Frankies are radio groups, interests are checkboxes, each with its name; the selected one is not shown by color alone; targets ≥ 44 pt / 48 dp; no text is cut at the largest font step; Reduce Motion stops the Frankies' movement. | Must |
| M01b-R14 | The app shall not log or send to Sentry the name, birth date, animal, interests or chosen Frankie; only the student id and which field changed (M01-R18). It shall not infer or show anything about the child from their choices (X01-R10). | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| M01b-AC01 | Given student mode, when the student taps their animal in Hoy, then Mi perfil opens with their name and grade and no field to edit them. | component |
| M01b-AC02 | Given 3 interests, then the others are disabled and the sentence appears; given 1, when they tap it, then it stays chosen and the screen says to leave at least one. | unit + component |
| M01b-AC03 | Given an `interestOther` from the guardian, when the student changes interests, then the request does not carry it. | component (mock API) |
| M01b-AC04 | Given a change of interests, when the student goes to Hoy, then the covers are those of the new interests. | component |
| M01b-AC05 | Given the student picks Frankie Dinámico, then Hoy greets with him, and progress and plan are the same. | component |
| M01b-AC06 | Given a second grader without a choice, then read-aloud is on; when they turn it off in the profile, then the switch in class is off. | unit + component |
| M01b-AC07 | Given the API fails, when a value is changed, then the previous one returns with a sentence. | component |
| M01b-AC08 | Given two quick changes, then both are sent in order and the screen ends with the last one. | unit |
| M01b-AC09 | Given one student without a lock, when they tap «Cambiar de perfil», then the picker opens with that student and «Encargado». | component |
| M01b-AC10 | Given Mateo changes profile and Sofía enters, then no query, name or cover of Mateo is left in the cache. | component |
| M01b-AC11 | Given no connection, then the four changes are disabled and «Lo que Frankie sabe de ti» opens. | component |
| M01b-AC12 | Given a screen reader, then the animals read as a group with the chosen one, for example «Tucán, elegido». | component (a11y) |

## Out of scope

- First choice of Frankie when entering for the first time (X01-R10) and creating the student (M01-R05).
- The guardian's controls over a student (M01, M10) and the student's notices.
- Frankie's voice, speed and subtitles (X01, cloud voice).
- Names for Frankie, photos, and anything unlocked by studying.

## Dependencies (Developer B)

Requested on JoseDanielRojas/tutoria#42 (A2 and B2). Contract changes, reviewed by both developers; `design.md` proposes the shape.
- [ ] 1. **A route for the student's own changes.** `PATCH /v1/students/:id` is only for guardians, and the database lets a student read their row but not change it. The route must accept only these four fields, and only for the student of the session.
- [ ] 2. **Two new fields** in `Student`: `tutorStyle` (B1 of X01) and `readAloud`. Today the app keeps read-aloud only on the device, so another tablet, or the guardian, does not see it.
- [ ] 3. JoseDanielRojas/tutoria#76: the profile picker (`GET /v1/device/students`).

## Decisions

- **Four things, no more** (design approved by Developer A, 2026-12; asked to Jose in #42, A2).
- **One read-aloud setting,** not one for screens and another for class: a child should not have to understand the difference (Developer A's call).
- **Covers follow the interests, also in the album.** The child chose them, and the screen says so first. Keeping old covers would need the cover saved on the server (B5 of X01) (Developer A's call).
- **Saved at once,** like the guardian's switches (M10-R06).

## Open questions (Jose)

1. **Can the guardian block these changes?** (#42, A2.) Proposed: not in the first version; the guardian sees and can change the same values.
2. **Privacy text** of M01b-R09. The draft in `design.md` names only the guardian under «Quién lo ve». Should it also say, in simple words, that the Frankie team can look at a class when there is a safety problem, and that the services Frankie uses read the photos and messages in order to teach?
3. **Art:** the animals are provisional. The mockup draws 6; the contract has 12.
4. **Older students** (secondary and advanced): same screen with their level theme, or different wording for «Tu animal»? Proposed: same screen.
