# M03 Upload material: frontend

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José), Jose (approves, per specs/README.md)
Scope refs: ALCANCE §3 (M3 Ingesta de contenido, M4 Mapa de contenidos), §4 steps 3-4, §11 (image quality), §10 (privacy) · System spec refs: FE-MAT-01, FE-MAT-02, FE-CAM-01..04, FE-STU-02 (upload entry point), FE-NAV-01, FE-X-02, FE-X-05..08, BE-ING-01..07, BE-X-04
Backend contract: JoseDanielRojas/tutoria#14 (`packages/contracts/src/ingestion/{uploads,materials,curriculum}.ts`)
Design refs: `DESIGN.md`, `specs/features/X01-frankie-brand/design.md`, `specs/features/M03-materials/mockup.html` (v2, open in a browser)

> **Slice:** this feature spec covers the **frontend** of M3/M4 in `apps/app`: taking or picking the pages, uploading them, waiting for processing, and the guardian's review of what the AI detected. The backend (BE-ING-*) is in #14; new backend needs are under *Dependencies*.

---

## Problem and goal

TutorIA's lessons come from the family's own material: photos of the book, the notebook or a worksheet. Today there is no way to get that material into the app. The family needs to photograph several pages quickly and well enough for the AI to read them, and an adult needs to check what the AI understood (subject, topic and its 3-6 pillars) before it becomes what the tutor teaches.

**Success:** a guardian or a student photographs a chapter in under a minute, with a guide that keeps the page framed and lit; the guardian then reviews and confirms the classification in a few taps, and the material shows up as ready for lessons.

## Users and scenarios

1. **Guardian uploads.** Ana opens Material, taps "Subir material", picks Sofía, leaves the subject on "No sé", photographs 3 pages of the math book with the in-app camera and taps "Subir 3 páginas". She leaves the screen while it processes.
2. **Guardian reviews.** A minute later the Material tab shows a dot and the material under "Para revisar". Ana opens it, sees the pages, the detected subject (Matemáticas), the suggested topic "Fracciones" (an existing topic) and four pillars. She chooses the topic, renames one pillar and taps "Confirmar". The material moves to "Listos".
3. **Illegible page.** One page came out blurry. The review shows "La página 2 se ve borrosa" and Ana retakes only that page; the material is processed again.
4. **Student uploads.** Mateo, in student mode on the family tablet, opens Materias → "Subir material", photographs his notebook and sees "¡Listo! Tu encargado lo va a revisar". He never sees the review.
5. **PDF.** Ana uploads a worksheet PDF from her computer (web) instead of photos.
6. **Something fails.** Processing fails (AI unavailable). The material shows "No pudimos leer este material" with a way to try again or discard it.

## Requirements

| ID | Requirement (EARS) | Priority |
|---|---|---|
| M03-R01 | The guardian's Material tab shall list the selected student's materials in three groups, newest first: "Para revisar" (`needs_confirmation`), "Procesando" (`uploaded`, `processing`) and "Listos" (`ready`), plus failed ones with their state. A `ready` material whose `error` is `AI_BUDGET_EXCEEDED` (its search index is still pending) is shown as ready. Each row shows a page thumbnail, the subject (or "Sin materia"), the page count and how long ago it was uploaded. | Must |
| M03-R02 | While any student of the family has a material in `needs_confirmation`, the Material tab icon shall show a dot (with an accessibility label saying there is material to review). | Must |
| M03-R03 | The new-upload screen shall ask for the student (guardian only; preselected when there is one student), an optional subject hint from the student's subjects (`GET /v1/students/:id/subjects`, default "No sé"), and the pages: up to 10 photos (`MAX_MATERIAL_PAGES`) **or** exactly one PDF, never both. Pages can be reordered and removed before uploading. | Must |
| M03-R04 | The app shall offer three page sources: an in-app camera ("Tomar foto"), the photo gallery ("Galería", several at once) and a file picker for PDF ("PDF"). On a device without a camera (e.g. a desktop browser) the camera option is hidden. | Must |
| M03-R05 | The in-app camera shall show a page-frame guide, take several pages in a row with a page counter, and offer "Listo (n)" to go back with the pages taken. After each photo, where exposure data is available, it shall warn "Esta foto quedó oscura" and offer to take it again (FE-CAM-01). | Must |
| M03-R06 | Before uploading, the app shall resize each photo to at most 2048 px on its long edge, encode it as JPEG (quality ≈ 0.8, so HEIC and PNG from the gallery become JPEG too) and drop all EXIF metadata, including location (FE-CAM-02). It shall reject a file over the contract's size limit (`UPLOAD_MAX_BYTES`: images 10 MB, PDF 20 MB) with a clear message before requesting an upload. | Must |
| M03-R07 | The upload shall run per page: `POST /v1/uploads` → `PUT` to the signed `uploadUrl` with its `headers` → `POST /v1/materials` with the `uploadIds` in page order and the subject hint. It shall show overall progress ("Subiendo página 2 de 3"), retry a failed page up to 3 times, request a new ticket when one expired, and keep going if the user leaves the screen while the app stays open (FE-CAM-03). No file names are sent. | Must |
| M03-R08 | After the material is created, the app shall show "Procesando…" and refresh its status (`GET /v1/materials/:id`) until it leaves `uploaded`/`processing`; the Material list refreshes the same way while it has processing items. The user may leave at any time. | Must |
| M03-R09 | When a material is `needs_confirmation`, the guardian shall review it on one screen: the page thumbnails (tap to enlarge, signed URLs refreshed when expired), extraction warnings, the subject (changeable among the student's subjects), the topic and the pillars, and confirm with `POST /v1/materials/:id/confirm`. | Must |
| M03-R10 | **The guardian always chooses the topic:** no topic option is preselected. The app shows "Agregar a un tema existente" (any existing topic of the chosen subject, `GET /v1/students/:id/topics?subjectId`) and "Tema nuevo" (title prefilled from `detection.topicTitle`, editable). The AI's proposal (`detection.proposal`) is marked "Sugerido" and nothing more. "Confirmar" stays disabled until a topic option is chosen and the pillars are valid. | Must |
| M03-R11 | The pillars ("pilares", learning objectives) shall be editable before confirming. **New topic:** the detected objectives, 3 to 6, each renamable, removable and addable, titles 1-200 characters. **Existing topic:** its current pillars (`GET /v1/topics/:id`) can be renamed but not removed (the API never deletes them), and detected pillars can be added while the topic stays within 3 to 6. | Must |
| M03-R12 | The review shall show each extraction warning in plain language: `ILLEGIBLE_PAGE` (and any page with legibility < 0.5) marks that page and offers "Volver a tomar"; `PARTIAL_PAGE`, `MULTIPLE_TOPICS`, `NOT_SCHOOL_MATERIAL` and `CONTAINS_PERSONAL_DATA` show their own message. Warnings never block confirming. | Must |
| M03-R13 | When the guardian retakes a page, the app shall upload the new photo and replace that page of the material, which is processed again (needs the replace-page endpoint, see *Dependencies*). | Must (after [B]) |
| M03-R14 | The guardian shall be able to discard a material from its review or failed state, with a confirmation (needs the discard endpoint, see *Dependencies*). | Must (after [B]) |
| M03-R15 | When a material is `failed`, the app shall say so in plain language from `error` (`AI_UNAVAILABLE`: try later; `AI_BUDGET_EXCEEDED`: the family reached its AI limit; `UPLOAD_MISSING`/`INTERNAL`: upload it again) and offer "Subir de nuevo" and "Descartar". | Must |
| M03-R16 | In student mode, the student shall reach "Subir material" from Materias and use the same steps (student preselected, larger controls at primary level, "tú"). After uploading, the student sees "¡Listo! Tu encargado lo va a revisar" and never sees the review, even though the API would allow it. | Must |
| M03-R17 | Every page source and the camera shall remind the user to photograph only pages of the book or notebook, never people; the app shall not use face detection or ask for photos of people (FE-CAM-04). | Must |
| M03-R18 | Errors from the API map through the central client (M01-R20): `CONSENT_REQUIRED` goes to the consent (guardian) or the blocked state (student), `AI_BUDGET_EXCEEDED` shows the AI-limit message, `VALIDATION` on uploads shows the size/type message, offline keeps the pages and offers to retry. | Must |
| M03-R19 | Every M03 screen shall have loading, empty, error and offline states, text from `packages/i18n` ("usted" for guardians, "tú" for students), accessibility labels on every control (the camera shutter, page thumbnails with their number, the dot) and targets ≥ 44 pt / 48 dp. Phone, tablet and desktop layouts follow FE-X-06. | Must |
| M03-R20 | The app shall never log or send to Sentry the photos, extracted text, topic or pillar titles, or signed URLs; only ids, counts, statuses and error kinds (M01-R18). Photos taken in the app are kept only until uploaded and are deleted from the device's cache afterwards. | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| M03-AC01 | Given a guardian with one student, when they take 3 photos in the in-app camera and tap "Subir 3 páginas", then three uploads are requested, each page is `PUT` to its signed URL, and `POST /v1/materials` is sent once with the three `uploadIds` in order (scope M3: "subir fotos… pide confirmación"). | integration (mock API) |
| M03-AC02 | Given a 4000×3000 photo with GPS EXIF, when it is prepared for upload, then the uploaded JPEG is at most 2048 px on its long edge and carries no EXIF. | unit (with fixture) + manual on device |
| M03-AC03 | Given a material in `processing`, when its status changes to `needs_confirmation`, then the processing screen and the Material list show it under "Para revisar" without a reload, and the Material tab shows the dot. | component (fake timers) |
| M03-AC04 | Given the review screen, then no topic option is selected and "Confirmar" is disabled; when the guardian picks "Tema nuevo" with 4 pillars and confirms, then the request has `newTopic` and 4 `objectives` without ids, and the material moves to "Listos". | component |
| M03-AC05 | Given the review with an existing topic chosen, then its current pillars cannot be removed, and adding pillars stops at 6 in total. | component |
| M03-AC06 | Given a page with legibility 0.3, then the review marks that page with the blurry-page message and "Volver a tomar"; the guardian can still confirm. | component |
| M03-AC07 | Given a device in student mode, when the student uploads a material, then they see the done message and no review screen is reachable from student mode. | component + e2e (mock API) |
| M03-AC08 | Given an upload in progress and the network drops, then the pages are kept, the screen shows the offline state, and "Reintentar" resumes from the first page not uploaded. | component |
| M03-AC09 | Given a PDF of 25 MB, when it is picked, then the app says it is too large and sends no request. | unit |
| M03-AC10 | Given any M03 flow, then no log event or Sentry breadcrumb contains extracted text, topic or pillar titles, or a signed URL. | unit (logger scrubbing) |
| M03-AC11 | Given a screen reader, then the shutter, each page thumbnail ("Página 2 de 3"), the warnings and the tab dot have labels, and all targets meet 44 pt / 48 dp. | component (a11y) + manual |
| M03-AC12 | Given a desktop browser without a camera, then the new-upload screen offers only "Galería" and "PDF". | component |

## Out of scope

- Uploads that keep running after the app is closed or killed (native background tasks): later; v1 continues while the app is open.
- Word or other document files (`kind: document`): the contract allows them, M03 v1 offers photos and PDF only.
- Push notifications when processing ends (`POST /v1/push-tokens` is not in the contract yet): the Material list and the tab dot cover it.
- Editing topics and pillars outside the review (`PATCH /v1/topics/:id`, `/objectives/:id`): the content map screens (subjects → topics) are a separate feature.
- A crop/rotate editor after taking a photo.
- Students confirming their own material (the API allows it; product decision: only the guardian confirms).

## Dependencies (Developer B)

Delivered in JoseDanielRojas/tutoria#14 (not merged yet):
- [x] `POST /v1/uploads` (`CreateUploadRequest` → `UploadTicket`), `POST /v1/materials`, `GET /v1/materials/:id`, `GET /v1/students/:id/materials`, `POST /v1/materials/:id/confirm`.
- [x] `GET /v1/students/:id/subjects`, `GET /v1/students/:id/topics?subjectId`, `GET /v1/topics/:id`.

Requested (contract changes, reviewed by both developers):
- [ ] **Replace one page** of a material (M03-R13), proposed `PUT /v1/materials/:id/pages/:pageNumber` with `{ uploadId }` → `Material`; the material goes back to `uploaded` and `material.extract` runs again. Allowed while `needs_confirmation` or `failed`.
- [ ] **Discard a material** (M03-R14), proposed `DELETE /v1/materials/:id` → 204; allowed while not `ready`; its pages are deleted from Storage.
- [ ] Confirm whether `CONTAINS_PERSONAL_DATA` pages are kept, and what the app should tell the guardian (see *Open questions*).

## Decisions

- **Anyone uploads, only the guardian confirms** (product decision, 2026-12-14).
- **The guardian always chooses the topic**; the AI's proposal is only labeled "Sugerido" (2026-12-14).
- **Retaking a page uses a new replace-page endpoint** rather than starting a new material (2026-12-14).
- **In-app camera** (`expo-camera`) with a frame guide, rather than the system camera (2026-12-14).
- Until the replace-page and discard endpoints exist, the review shows the blurry-page warning without "Volver a tomar" and failed materials offer only "Subir de nuevo" (Developer A's call).

## Open questions

- `CONTAINS_PERSONAL_DATA` (privacy): should the guardian be told to discard the material, or is it enough to warn? Does the backend keep those pages? (for Jose and José)
- `AI_BUDGET_EXCEEDED` copy and whether a student should see anything beyond "Tu encargado lo va a revisar" (money, for Jose).
