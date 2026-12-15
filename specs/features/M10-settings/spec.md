# M10 Guardian settings: frontend

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José, who also approves per specs/README.md)
Scope refs: ALCANCE §5.3 (notificaciones: horario de silencio, máximo por día por estudiante, «el encargado elige qué recibe él y qué recibe el estudiante»), §10 (privacidad: ver, descargar y borrar; borrado real), §13 AC «el encargado puede descargar y borrar todos los datos de un estudiante» · System spec refs: FE-SET-01, FE-ALR-01 (budget), BE-NOT-01..03, BE-PRV-01..04, DB-30, DB-35
Backend contract: JoseDanielRojas/tutoria#18 (`families`, `notifications`, `privacy`)
Design refs: `DESIGN.md`, `specs/features/X01-frankie-brand/`, `specs/features/M10-settings/mockup.html`

> **Slice:** the guardian's Ajustes: family (name, timezone, quiet hours), notifications for the guardian and for each child (including M11's study notices) with a daily cap per child, AI usage, and privacy (export a child's data, delete a child, close the family account). Devices, consents, student profiles, PIN and adding students are specified in M01 (JoseDanielRojas/tutoria#4, M01-R15, M01-R19); Ajustes links to them.

---

## Problem and goal

Guardians need one place to control what reaches them and their children, to understand how much of the month's AI use is left, and to exercise their privacy rights over a minor's data: see it, download it and delete it for real.

**Success:** a guardian changes who gets which notice in a few taps; knows what happens when the month's use runs out; downloads a child's data; and can delete a child only on purpose, with a copy offered first.

## Users and scenarios

1. **Quiet evenings.** Ana sets quiet hours to 8:30 pm – 6:30 am.
2. **Fewer notices.** She turns off «Plan actualizado» for herself and sets Mateo's daily maximum to 2.
3. **Usage.** «Uso de Frankie: 64 % de diciembre. Se renueva el 1 de enero.»
4. **Download.** She requests Sofi's data; later «Lista · disponible hasta mañana 4:00 pm» → Descargar.
5. **Delete.** She deletes Mateo's old test profile: offered a copy, types «Mateo» and her password → gone.

## Requirements

| ID | Requirement (EARS) | Priority |
|---|---|---|
| M10-R01 | **Ajustes hub** (FE-SET-01): groups Familia (family name and country, quiet hours, Hijos → M01 student list), Avisos y uso (Notificaciones, Uso de Frankie with the current percentage), Seguridad (Dispositivos and Consentimientos → M01, Privacidad y datos), and «Cerrar sesión». Destructive actions appear only inside Privacidad, in the danger color. | Must |
| M10-R02 | **Family:** edit the family name and timezone (searchable list, default America/Costa_Rica) with `PATCH /v1/families/me`. | Must |
| M10-R03 | **Quiet hours:** start and end time pickers (15-minute steps, may cross midnight), explained in one sentence («Ningún aviso llega en estas horas, salvo alertas de seguridad graves»), saved with `PATCH /v1/families/me`. | Must |
| M10-R04 | **Notifications for the guardian** (`GET/PUT /v1/notification-preferences`, recipient = the guardian): one switch per type: empezó a estudiar, terminó de estudiar (M11), examen próximo, tema para reforzar, logros, plan actualizado, aviso de uso de Frankie; **alertas de seguridad** shown on and locked («Siempre activas»). Push channel only in phase 1. | Must |
| M10-R05 | **Notifications for each child** (product scope: the guardian decides): per student, switches for sesión del día, examen próximo, logros, and the **daily maximum** (1-10, default from the backend) (see *Dependencies*). Students cannot change these from their device. | Must |
| M10-R06 | Changes to switches save on toggle (optimistic, rolled back with a sentence on error); the daily maximum saves on release. | Must |
| M10-R07 | **Uso de Frankie** (product decision: percentage, no money): percentage of the month's included use with a bar, the renewal date, what happens when it runs out in plain words («Sus hijos podrán ver su plan, su progreso y las clases anteriores, pero Frankie no dará clases nuevas hasta el próximo mes»), that a notice comes at 80 %, and this month's activity per child (lessons, pages read). No amounts in dollars or tokens. (See *Dependencies*.) | Must |
| M10-R08 | **Download a child's data** (BE-PRV-01): «Descargar sus datos» per child (`POST /v1/students/:id/export`); the row shows the latest request from `GET /v1/data-requests` (Preparando…, Lista · disponible hasta <fecha y hora>, No se pudo preparar · Reintentar); «Descargar» opens the signed URL in the system browser or share sheet. | Must |
| M10-R09 | **Delete a child** (product decision A, immediate): a screen that states it cannot be undone and lists what is deleted; offers «Descargar sus datos» first; requires typing the child's name exactly and the guardian's password (re-authentication, see *Dependencies*); then `DELETE /v1/students/:id`. On success the child disappears from every list on this device, the app returns to Ajustes with «Se borró el perfil de <nombre>», and paired devices drop the profile on their next refresh. | Must |
| M10-R10 | **Close the family account** (BE-PRV-03): same pattern: what happens and when data is purged (`purgeAfter`), offer to download each child's data, type the family name, password, then `POST /v1/families/me/close`; on success, sign out on this device. | Must |
| M10-R11 | Loading, error and offline states; offline disables privacy actions with «Necesita conexión»; i18n («usted»); targets ≥ 44 pt / 48 dp; switches have labels for screen readers. | Must |
| M10-R12 | **Privacy:** the app never logs family or child names, passwords or download URLs; the password is held only for the re-authentication call; export URLs are never cached. | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| M10-AC01 | Given quiet hours 8:30 pm – 6:30 am, when saved, then `PATCH /v1/families/me` carries `20:30` and `06:30`. | component (mock API) |
| M10-AC02 | Given the guardian's preferences, then the safety row is on and cannot be turned off. | component |
| M10-AC03 | Given a child's daily maximum changed to 2, then the request for that student carries 2; given an API error, then the control returns to its old value with a sentence. | component |
| M10-AC04 | Given usage at 64 %, then the screen shows 64 %, the renewal date and no money amount. | component |
| M10-AC05 | Given an export `running`, then the row reads «Preparando…»; given `done` with a download, then «Lista · disponible hasta …» and «Descargar» opens the URL. | component |
| M10-AC06 | Given the delete screen, then «Borrar» stays disabled until the typed name matches exactly and a password is entered; on success the child is gone from the lists. | component |
| M10-AC07 | Given a wrong password, then no delete request is sent and a sentence is shown. | component |
| M10-AC08 | Given any M10 screen, then no log event contains names, passwords or URLs. | unit (logger scrubbing) |

## Out of scope

- Devices, consents, student profiles, PIN, adding students (M01).
- Email and WhatsApp channels (phases 2 and 3).
- Restoring a deleted child (decision A: deletion is immediate and final).
- Billing and plan changes.

## Dependencies (Developer B)

Delivered in JoseDanielRojas/tutoria#18 (not merged yet): `PATCH /v1/families/me`, notification preferences, export, delete student, close family, data requests.

Requested (contract change, reviewed by both developers):
- [ ] **Daily maximum per child:** expose and edit `students.max_notifications_per_day` (e.g. on `PATCH /v1/students/:id` or the preferences endpoint).
- [ ] **Safety cannot be turned off** for guardians: the preferences endpoint refuses disabling `safety`.
- [ ] **Re-authentication for deleting a child and closing the family:** apply the `RECENT_AUTH_REQUIRED` check (5 min, as for the guardian PIN) to `DELETE /v1/students/:id` and `POST /v1/families/me/close`; the app signs in again with the password right before.
- [ ] **AI usage for the guardian** (extends the M11 ask): `GET /v1/families/me/usage` → `{ percentUsed, periodEnd, state: 'ok' | 'warning' | 'exhausted', students: [{ studentId, lessons, pagesRead }] }`, no money; and a `budget_warning` notification type at 80 %.
- [ ] **Deleted child disappears at once:** confirm the student is hidden from every list and device as soon as `DELETE` returns, while the purge job runs.
- [ ] Optional: a notification when an export is ready.

## Decisions

- **Deleting a child is immediate and final**, after offering a download, typing the name and the password (product decision A, 2026-12-14).
- **AI usage shown as a percentage, never money** (product decision, 2026-12-14).
- **Safety alerts cannot be turned off**; **children's notices are decided by the guardian** (Developer A's proposals; not objected).

## Open questions

- Can a closed family be reopened before `purgeAfter`? The close screen copy depends on it.
- Copy of the deletion and closing screens: for Jose.
