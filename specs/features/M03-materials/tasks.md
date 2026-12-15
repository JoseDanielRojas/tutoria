# M03 Upload material: frontend tasks

One task per PR (`feat/<req-id>-<slug>`), in order. Owner: Developer A unless marked **[B]**. Each task names the requirements it covers and its test.

## Prerequisites
- [ ] 0a. **[B]** `packages/contracts` ingestion schemas and the material/upload/curriculum endpoints. In review: JoseDanielRojas/tutoria#14. Until merged, tasks run against mocks validated by the #14 schemas.
- [ ] 0b. **[B]** Replace-page and discard-material endpoints (see spec *Dependencies*).
- [ ] 0c. M01 task 1b (API client wired to the contract), after #8 merges.

## Tasks
- [ ] 1. Server state with TanStack Query (FE-X-02; new dependency, asked first) and the M03 API calls parsed with the #14 schemas, with mocks in `src/api/mocks/m3.ts` — covers M03-R08, M03-R18, test: `src/api/mocks/m3.test.ts`, `src/features/materials/materials-api.test.ts`.
- [ ] 2. Image preparation and size checks (`expo-image-manipulator`, web canvas) — covers M03-R06, M03-R20, test: `src/features/materials/prepare-image.test.ts` (M03-AC02, M03-AC09).
- [ ] 3. Upload queue and platform upload with progress (`expo-file-system`, XHR on web): tickets, `PUT`, retries, expired tickets, create — covers M03-R07, M03-R18, test: `src/features/materials/upload-queue.test.ts` (M03-AC01, M03-AC08).
- [ ] 4. Material tab list with groups, polling and the tab dot — covers M03-R01, M03-R02, M03-R08, test: component (M03-AC03).
- [ ] 5. New-upload screen: student, subject hint, page tray, Galería and PDF sources (`expo-image-picker`, `expo-document-picker`) — covers M03-R03, M03-R04, M03-R17, test: component (M03-AC12).
- [ ] 6. In-app camera (`expo-camera`, web `getUserMedia`): frame guide, multi-shot, dark-photo warning, permission states — covers M03-R05, M03-R17, test: component + manual on iOS/Android/web.
- [ ] 7. Uploading and processing screen — covers M03-R07, M03-R08, test: component.
- [ ] 8. Review and confirm: topic choice without preselection, pillar editor, warnings — covers M03-R09..R12, test: component (M03-AC04..AC06).
- [ ] 9. Failed state and the stopgap ("Subir de nuevo") — covers M03-R15, test: component.
- [ ] 10. Student upload from Materias and the done screen — covers M03-R16, test: component + mock-API e2e (M03-AC07).
- [ ] 11. **After 0b:** retake one page and discard a material — covers M03-R13, M03-R14, test: component.
- [ ] 12. Accessibility and logging pass for all M03 screens — covers M03-R19, M03-R20, test: component a11y + logger scrubbing (M03-AC10, M03-AC11).
