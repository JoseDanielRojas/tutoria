# M10 Guardian settings: frontend design

Companion to `spec.md`. Contracts: JoseDanielRojas/tutoria#18 (`families`, `notifications`, `privacy`).

## Approaches considered

**Deleting a child**
- **A. Immediate (chosen).** Offer a download, type the name, re-enter the password, delete. Matches «el borrado es real»; simplest.
- B. Seven days to undo. Protects against mistakes, but keeps a minor's data a week and needs a restore endpoint.

**AI usage**
- **Percentage of the month (chosen).** Understandable; no money talk with families.
- Dollars or tokens: precise but confusing and invites cost anxiety.

**Layout:** one sensible way: a grouped settings list with drill-down screens; dangerous actions only inside Privacidad.

## Screens and routes

| Screen | Route | Notes |
|---|---|---|
| Ajustes | `guardian/(tabs)/settings.tsx` | hub |
| Familia | `guardian/settings/family.tsx` | name, timezone |
| Horas de silencio | `guardian/settings/quiet-hours.tsx` | |
| Notificaciones | `guardian/settings/notifications.tsx` | «Para usted» + per child |
| Uso de Frankie | `guardian/settings/usage.tsx` | |
| Privacidad y datos | `guardian/settings/privacy.tsx` | export rows, delete, close |
| Borrar a un hijo | `guardian/settings/delete-student/[id].tsx` | |
| Cerrar la cuenta | `guardian/settings/close-family.tsx` | |
| Dispositivos, Consentimientos, Hijos | M01 routes | linked |

## Data flow

| Need | Call | Query key |
|---|---|---|
| Family | `GET /v1/me` · `PATCH /v1/families/me` | `['me']` |
| Preferences | `GET/PUT /v1/notification-preferences` | `['notification-prefs']` (optimistic) |
| Daily maximum | requested field | `['students']` |
| Usage | `GET /v1/families/me/usage` (requested) | `['usage']`, refetch on focus |
| Data requests | `GET /v1/data-requests` (poll every 10 s while any is `pending`/`running` and the screen is open) | `['data-requests']`, never persisted |
| Export / delete / close | `POST /v1/students/:id/export` · `DELETE /v1/students/:id` · `POST /v1/families/me/close` | idempotency keys; invalidate `students`, `data-requests`, everything for that student |

- **Re-authentication:** the delete and close screens call the auth adapter's `reauthenticate(password)` (Supabase `signInWithPassword` for the signed-in email) right before the request; on `RECENT_AUTH_REQUIRED` they ask for the password again. The password lives only in component state and is cleared after the call.
- **After deleting a child:** remove every query keyed by that `studentId`, clear the child from the student switcher, and drop any local records (M06 open assessment, M05 drafts) for that student.

## Pure functions (`src/features/settings/`)

- `quietHoursLabel(start, end)`: «8:00 pm – 6:30 am», crossing midnight.
- `prefsView(preferences, students)`: rows for «Para usted» and per child, with `safety` locked.
- `exportRowState(requests, studentId, now)`: Preparando / Lista hasta … / Vencida / Falló.
- `canConfirmDelete(typed, name, password)`: exact match after trimming; case-sensitive.
- `usageView(usage)`: percentage, renewal date, state sentence.

## Components (new)

`SettingsGroup`, `SettingsRow`, `SwitchRow` (with `locked`), `Stepper` (daily maximum), `TimePickerRow`, `TimezonePicker`, `UsageMeter`, `ExportRow`, `DangerScreen` (shared by delete and close: what happens, download offer, typed confirmation, password, danger button).

## Copy samples (drafts for Jose)

- «Ningún aviso llega en estas horas, salvo alertas de seguridad graves.» · «Alertas de seguridad · Siempre activas»
- «64 % del uso incluido en diciembre. Se renueva el 1 de enero.» · «Le avisaremos al llegar al 80 %.»
- «Esto no se puede deshacer. Se borran de inmediato su perfil, fotos, material, clases, evaluaciones y progreso.» · «¿Quiere guardar una copia antes?» · «Escriba «Sofi» para confirmar» · «Borrar a Sofi para siempre» · «Se borró el perfil de Sofi.»

## Risks

- **Requested backend pieces:** daily maximum, safety lock, re-auth on delete/close, usage endpoint. M10-R05, R07 and the server side of R09/R10 wait for them.
- **Re-auth with social sign-in:** if guardians ever sign in with Google/Apple, password re-entry becomes a provider re-auth; out of scope today (email + password only).
