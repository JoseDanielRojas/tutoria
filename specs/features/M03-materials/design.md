# M03 Upload material: frontend design

Companion to `spec.md`. Contracts: JoseDanielRojas/tutoria#14 (`packages/contracts/src/ingestion/*`).

## Approaches considered

**Who confirms the classification**
- A. Only the guardian uploads and confirms; students upload in a later phase. Simplest, but students cannot add material.
- **B. Anyone uploads, the guardian confirms (chosen).** The student's upload waits under "Para revisar". A child never edits their own curriculum; the cost is that the material is not usable until the guardian reviews it.
- C. Depends on level (secondary/advanced confirm, primary does not). Two flows to build and test.

**Retaking an illegible page**
- **1. A replace-page endpoint (chosen).** The guardian retakes only the bad page. Needs a contract change from José.
- 2. Keep photos on the device and re-upload everything as a new material. Rejected: with B the guardian usually reviews on another device, without the photos.
- 3. No retake in v1: "Confirmar igual" or start over. Used only as the stopgap until the endpoint exists.

**Camera**
- **A. In-app camera with `expo-camera` (chosen).** Frame guide, page counter, several pages in a row, the dark-photo warning. More screen work, tested on iOS, Android and web.
- B. The system camera through `expo-image-picker`. Simplest, but no frame guide (FE-CAM-01) and one round trip out of the app per page. `expo-image-picker` is still used for "Galería".

## Routes (Expo Router)

```
src/app/guardian/(tabs)/material.tsx          Material list (replaces the placeholder) + tab dot
src/app/guardian/material/new.tsx             New upload (student, subject hint, pages)
src/app/guardian/material/camera.tsx          In-app camera, full screen (modal presentation)
src/app/guardian/material/[id].tsx            One material: processing / review / ready / failed
src/app/student/material/new.tsx              Student upload (student fixed, student theme)
src/app/student/material/camera.tsx           Same camera component
src/app/student/material/done.tsx             "¡Listo! Tu encargado lo va a revisar"
```

The student routes live outside `student/(tabs)/` so the camera opens without the tab bar. Entry point for students: a "Subir material" button on Materias (`student/(tabs)/subjects.tsx`, FE-STU-02).

## Screens

Mockups (v2), reviewed on 2026-12-14: `mockup.html` in this folder (six phone screens; draft copy).

1. **Material (guardian tab).** Student chips (when > 1), primary "＋ Subir material", then groups "Para revisar", "Procesando", "Listos", failed rows with their state. Empty state: a short explanation and the upload button. Tablet/desktop: the same list in a centered column (max 720 px); the review opens as its own route.
2. **New upload.** "¿Para quién?" chips, "Materia (opcional)" chips with "No sé" selected, the page tray (thumbnails with their number, remove ✕, drag to reorder on tablet/desktop, "Mover" buttons on phone), the three sources, the no-people reminder, and the footer "Subir n páginas" (disabled with 0 pages). Choosing a PDF replaces the tray with one PDF tile; adding photos to a PDF asks to replace it.
3. **Camera.** Full-screen stage (`stage` token), page-frame corners in mint, "Página n · que se vea completa", shutter (≥ 72 pt), "Cancelar" and "Listo (n)". After each shot a small thumbnail flies to the counter; a dark photo shows the warning sheet "Esta foto quedó oscura. ¿La tomamos otra vez?" with "Tomar otra vez" / "Usarla así". Permission denied: an explanation and a button to open the system settings; "Galería" stays available.
4. **Uploading and processing.** "Subiendo página 2 de 3" with a progress bar, then "Procesando…" with the mint spinner and "Suele tardar menos de un minuto. Puede salir: lo encuentra en Material." Reduced motion: the spinner becomes a static icon with the text.
5. **Review (guardian).** Page thumbnails (flagged ones outlined in `reinforce`), warnings, Materia (with "Cambiar"), Tema (two radio options, none preselected, "Sugerido" tag on the proposal; "Agregar a un tema existente" opens a picker of the subject's topics), Pilares (3-6) list with rename ✎, remove, "＋ Agregar pilar", and the footer "Confirmar" (disabled until valid) + "Descartar material" (when the endpoint exists). Tablet/desktop: pages on the left (sticky), form on the right.
6. **Student done.** "¡Listo!" in Barlow Condensed, an illustration, "Tu encargado lo va a revisar. Después lo vas a ver en tus materias.", "Subir otra" and "Volver a Hoy". Primary level: bigger type and buttons, the read-aloud button (FE-NAV-04).

## Data flow and API

| Step | Call | Contract |
|---|---|---|
| Subjects for the hint and the review | `GET /v1/students/:id/subjects` | `StudentSubjectList` |
| Ticket per page | `POST /v1/uploads` `{ purpose: 'material', studentId, contentType, sizeBytes }` | `CreateUploadRequest` → `UploadTicket` |
| Send the file | `PUT uploadUrl` with `ticket.headers` (direct to Storage, not through the API client) | — |
| Create | `POST /v1/materials` `{ studentId, uploadIds, subjectHint? }` | `CreateMaterialRequest` → `Material` |
| Status / review | `GET /v1/materials/:id` | `Material` (with `detection`, `pages[]` signed URLs) |
| List | `GET /v1/students/:id/materials` | `MaterialList` |
| Topics for "existing topic" | `GET /v1/students/:id/topics?subjectId` · `GET /v1/topics/:id` | `TopicList` · `TopicDetail` |
| Confirm | `POST /v1/materials/:id/confirm` | `ConfirmMaterialRequest` → `ConfirmMaterialResponse` |
| Retake (after [B]) | proposed `PUT /v1/materials/:id/pages/:pageNumber` `{ uploadId }` | new |
| Discard (after [B]) | proposed `DELETE /v1/materials/:id` | new |

- **Upload queue** (`src/features/materials/upload-queue.ts`): one module-level queue per app session that owns a pending material (student, hint, local page files) and runs the steps of M03-R07. Screens subscribe to its state, so leaving the screen does not stop it. A ticket within 60 s of `expiresAt` is replaced before the `PUT`. Each page retries 3 times with backoff; then the queue pauses in an error state with "Reintentar".
- **Progress:** native uses `expo-file-system` upload tasks (progress callbacks); web uses `XMLHttpRequest` `upload.onprogress`. Both behind `src/platform/upload.{native,web}.ts` (FE-X-09).
- **Image preparation:** `expo-image-manipulator` resizes to ≤ 2048 px and re-encodes to JPEG 0.8, which drops EXIF. Web uses a canvas. The size check against `UPLOAD_MAX_BYTES` runs on the prepared file.
- **Dark-photo check:** native reads the EXIF returned by `takePictureAsync({ exif: true })` (iOS `BrightnessValue`; Android exposure time × ISO) before it is stripped; web samples the captured frame's mean luminance on a canvas. Thresholds are constants, tuned on devices. No data leaves the device.
- **Polling:** `GET /v1/materials/:id` every 3 s while the processing screen is open and the status is `uploaded`/`processing`; the list every 10 s while it has such items and the app is in the foreground. Stops after 5 minutes with "Está tardando más de lo normal".
- **Server state:** FE-X-02 names TanStack Query. M03 is the first feature that needs polling, refetch-on-focus and invalidation after confirm, so task 1 proposes adding `@tanstack/react-query` (new dependency, asked first). Query keys: `['materials', studentId]`, `['material', id]`, `['subjects', studentId]`, `['topics', studentId, subjectId]`, `['topic', id]`. Confirm invalidates the material, the list and the topics.
- **Signed URLs** (≤ 10 min): when `urlExpiresAt` has passed, the review refetches the material before showing a page.
- **Tab dot:** derived from `['materials', studentId]` for each student of the family (any `needs_confirmation`).

## Error mapping (in addition to M01's)

| Case | Behavior |
|---|---|
| `CONSENT_REQUIRED` (`ai_processing`) on create | M01-R16 routing; the pages stay in the queue for after the consent |
| `AI_BUDGET_EXCEEDED` on create | Guardian: "Su familia alcanzó el límite de uso de IA de este mes." Student: the done screen still says "Tu encargado lo va a revisar"? (open question) |
| `VALIDATION` `upload_expired` | request a new ticket and re-send the page |
| `CONFLICT` `upload_already_used` | the queue skips to creating the material with the tickets it has |
| `VALIDATION` on size/type | "Este archivo es muy grande" / "Solo fotos o un PDF" |
| `failed` material | M03-R15 copy by `error` |

## Components (new)

`PageTray`, `PageThumb`, `PageSourceButtons`, `MaterialCamera` (+ `.web.tsx`), `FrameGuide`, `UploadProgress`, `ProcessingState`, `MaterialRow`, `TopicChoice`, `PillarEditor`, `WarningList`. In `src/components/materials/` (presentational) and `src/features/materials/` (screens, queue, API mapping), with tests per the ACs.

## Copy samples (es-CR, drafts for Jose)

- No-people reminder: "Tome fotos solo de páginas del libro o cuaderno, nunca de personas." (student: "Toma fotos solo de páginas…")
- Dark photo: "Esta foto quedó oscura. ¿La tomamos otra vez?"
- Processing: "Frankie está leyendo las páginas. Suele tardar menos de un minuto."
- Review title: "Revise lo que encontramos"
- Blurry page: "La página 2 se ve borrosa. Tómela otra vez para que Frankie la lea bien."
- Student done: "¡Listo! Tu encargado lo va a revisar."

## Risks

- **New dependencies** (asked before installing, one task each): `expo-camera`, `expo-image-picker`, `expo-document-picker`, `expo-image-manipulator`, `@tanstack/react-query`; `expo-file-system` becomes a direct dependency (already in the tree).
- **Exposure metadata** differs by device; the dark-photo warning may be missing on some Android phones (allowed by FE-CAM-01, "where available").
- **Web camera on desktop** is poor for book pages: the camera button shows only when a camera exists, and Galería/PDF come first on desktop.
- **Leaving the app during upload** stops the queue on native (no background task in v1); the pages stay in the cache and the queue resumes on return while the app process lives.
- **Retake and discard** depend on new endpoints; until then the stopgap in *Decisions* applies.
- **#14 and #8 are not merged**: tasks run against mocks validated with the #14 schemas, like M01.
