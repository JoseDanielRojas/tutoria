# M01 amendment: link a device with a code, profiles like a streaming app

Status: Draft
Owner: Developer A (Errol) · Reviewers: Developer B (José), Jose (approves)
Amends: `spec.md` (M01-R05, R06, R09-R13, R15; AC06-AC08), `design.md` (Student mode, routes, data flow) · System spec refs: BE-AUTH-01, 03, 04, 05, 09, 10, 12, DB-11, DB-13
Contract impact: **yes** (`packages/contracts`, new device-link schemas, optional student PIN). Both developers review.

---

## Why

Today a guardian has to sign in on the child's tablet to turn on student mode, set a guardian PIN first, and every child types a PIN each time. That is three things to remember for a family that only wants the child to study. Errol's goal: the child never thinks about emails, passwords or codes; the guardian sets things up once, from their own phone, the way families already link a TV to a streaming account.

**Success:** a guardian links a new tablet in under a minute without signing in on it; after that, the tablet opens on the family's profiles and a child taps their avatar to study.

## Goals

- The guardian signs in once per phone (Google, Apple, email + password, magic link) and later opens the app with what the phone uses to unlock (Face ID, fingerprint, phone passcode).
- Any new device (tablet, phone, computer) is linked to the family with a short code shown on that device and approved by the guardian from their phone.
- A linked device stays linked and opens on the family's profile picker, usable by any child of the family.
- A profile lock (PIN) is optional per child, off by default.

## Non-goals

- A limit on how many devices a family can link (discussed and dropped by Errol).
- The "study link" for children with no device that has the app (later, separate spec).
- Passkeys (ask José whether Supabase Auth supports them; later).
- A second guardian per family (unchanged, after the MVP).

## Anti-goals

- A code that, once seen or guessed, opens a family's data on someone else's device without an adult approving it.
- A child being asked for an email, a password or a code to study on a linked device.

## Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | **The new device shows a code; the guardian approves it in their app with Face ID** (device authorization, as TVs do). A QR with the same code is a shortcut when both devices are together. | An adult with an unlocked session approves every link, so guessing a code is useless; works at a distance (code read over the phone). The new device polls for a few seconds; more backend work than B. | **Chosen** (Errol) |
| B | The guardian's app shows a 4-digit code; it is typed on the new device. | Easiest to explain, but the code alone opens a minor's family data: anyone who sees, guesses or receives it in a screenshot links a device. Needs short expiry, single use and attempt limits, and stays the weakest link. | Rejected |
| C | QR only: the new device shows a QR that the guardian scans. | Fastest, but both devices must be in the same place. | Kept as a shortcut inside A |

## User flows

1. **Guardian, first time on a phone.** Downloads the app → "Crear cuenta" / "Ya tengo cuenta" → Google, Apple (shown first on iOS), email + password or magic link → onboarding as in M01-R02 (the student step no longer requires a PIN). After the first sign-in the app offers "Entrar con Face ID / huella la próxima vez".
2. **Guardian, next times.** Opens the app → the phone's unlock prompt (Face ID, fingerprint or phone passcode) → guardian home. If the stored session is gone, a normal sign-in.
3. **Link a tablet.** On the tablet: "Soy estudiante / Vincular este dispositivo" → the screen shows a code (`K7P4`) and a QR, with "Pídale a su encargado que lo apruebe en su teléfono". On the guardian's phone: "Vincular un dispositivo" (Ajustes > Dispositivos, and the setup checklist) → scan the QR or type the code → confirmation card "¿Vincular este dispositivo a la familia Rojas? Tablet Android · pedido hace 1 minuto" with an editable name ("Tablet de la sala") → Face ID → done. The tablet moves on to the profile picker by itself within a few seconds.
4. **Child studies.** Opens the app on a linked device → "¿Quién va a estudiar?" with every child of the family → taps their avatar → their home. A child with the profile lock on types their PIN after tapping.
5. **Student mode on the guardian's own phone.** In a child's profile the guardian taps "Modo estudiante en este teléfono" → Face ID → the phone becomes a linked device (no code needed, the guardian is already signed in on it).
6. **Back to guardian mode.** The picker shows an "Encargado" tile. On the guardian's own phone it asks for the phone's unlock (Face ID / fingerprint / passcode), and the phone then opens in guardian mode until student mode is turned on again. On the kids' tablet it asks for a full guardian sign-in, and that session ends when the guardian goes back to the profiles or after 15 minutes without use.
7. **Manage.** Ajustes > Dispositivos lists the linked devices (name, platform, linked date, last used) and "Desvincular". A child's profile has "Candado del perfil" (on/off, PIN).

## Requirements

New and changed requirements. IDs continue M01's numbering; "replaces" means the old text is removed from `spec.md` when this amendment is merged.

| ID | Requirement (EARS) | Priority |
|---|---|---|
| M01-R21 | When a guardian has signed in on a device, the app shall offer to protect later openings with the device's own authentication (biometrics, with the device passcode as fallback), and when it is turned on the app shall require it before showing any guardian screen after a cold start or after 5 minutes in the background. | Must |
| M01-R22 | When an unlinked device chooses "Vincular este dispositivo", the app shall request a link (`POST /v1/device-links`) and show the returned code in large type and as a QR, with the time left, and shall poll for the result at the interval the API returns until it is approved, expired or cancelled. | Must |
| M01-R23 | The link code shall be 4 characters from an alphabet without look-alike characters (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`), valid for 10 minutes, single use, and shall grant nothing by itself: only a guardian approval links the device. | Must |
| M01-R24 | When a guardian enters or scans a link code, the app shall show the requesting device's platform and how long ago it asked, let the guardian name the device, require the device's own authentication (M01-R21) and then approve (`POST /v1/device-links/approve`). Unknown or expired codes show "Ese código no existe o ya venció" without saying which. | Must |
| M01-R25 | When the link is approved, the new device shall receive its `deviceId` and device secret exactly once from the poll, store the secret only through the secure-store adapter, and open the profile picker. | Must |
| M01-R26 | While a device is linked, the app shall open on the profile picker with every student of the family and an "Encargado" tile; a student without a profile lock enters with one tap (`POST /v1/student-sessions` without `pin`); a student with a profile lock goes to the PIN pad (M01-R12 unchanged). When the family has exactly one student and no lock, the picker is skipped. | Must |
| M01-R27 | When the "Encargado" tile is chosen, the app shall require the device's own authentication if a guardian session exists on the device, and a full guardian sign-in otherwise. | Must |
| M01-R28 | The guardian app shall let the guardian turn a child's profile lock on (set a 4-6 digit PIN, entered twice) or off, from the child's profile in Ajustes. | Must |
| M01-R29 | When the guardian chooses "Modo estudiante en este teléfono", the app shall require the device's own authentication and pair the current device (`POST /v1/devices`) without a code. The phone stays linked, and on every start it opens in the last mode used: the profile picker if it was left in student mode, guardian mode if the guardian went back to it (Errol's decision). | Must |
| M01-R30 | Where a device is linked and the guardian signed in on it through the "Encargado" tile with a full sign-in (no guardian session existed there before), the app shall sign the guardian out when they go back to the profile picker or after 15 minutes without use, so the next "Encargado" always needs a full sign-in on that device (Errol's decision). | Must |
| M01-R05 (changed) | The add-student form shall not ask for a PIN; the profile lock is set later (M01-R28). Everything else in M01-R05 is unchanged. | Must |
| M01-R06 (changed) | The done screen offers "Empezar la primera clase en este teléfono" (M01-R29), "Vincular la tablet o el teléfono de Sofía" (link flow) and "Ir al inicio". | Must |
| M01-R09 (removed) | Guardian PIN before pairing: replaced by M01-R21 and M01-R29. | — |
| M01-R10 (changed) | Pairing stores the device secret only through the secure-store adapter; guardian mode on that device is locked as in M01-R27. | Must |
| M01-R11 (replaced) | By M01-R26. | — |
| M01-R13 (replaced) | By M01-R27. The guardian PIN stays only as the fallback on web and on devices with no biometrics and no passcode. | Must |
| M01-R15 (changed) | Ajustes > Dispositivos adds "Vincular un dispositivo"; "change the student PIN" becomes the profile lock (M01-R28). | Must |

## Acceptance criteria

| ID | Given / When / Then | Test type |
|---|---|---|
| M01-AC15 | Given an unlinked tablet showing a code, when the guardian enters it on their phone and confirms with device authentication, then within 2 poll intervals the tablet shows the family's profile picker, and the device appears in Ajustes > Dispositivos. | e2e (mock API) |
| M01-AC16 | Given a code older than 10 minutes, or already used, when the guardian enters it, then the app shows "Ese código no existe o ya venció" and no device is created; the tablet offers a new code. | integration (API) + component |
| M01-AC17 | Given a request to `POST /v1/device-links/:id/claim` with a wrong poll secret, then the API answers as if the link did not exist and never returns a device secret; the device secret is returned at most once. | integration (API) |
| M01-AC18 | Given a linked device and a family with two students without locks, when a student taps their avatar, then they land on their home with no PIN pad; when one student has the lock on, tapping that avatar opens the PIN pad. | component + e2e (mock API) |
| M01-AC19 | Given a linked tablet with no guardian session, when "Encargado" is chosen, then a full sign-in is required; on the guardian's own phone the device authentication prompt is shown instead. | e2e |
| M01-AC20 | Given the guardian turned on device authentication, when the app returns from more than 5 minutes in the background, then no guardian screen is visible until authentication succeeds. | e2e (Maestro) |
| M01-AC22 | Given the guardian's phone left in student mode, when the app restarts, then it opens on the profile picker; after the guardian returns to guardian mode with device authentication and restarts the app, then it opens in guardian mode. | e2e |
| M01-AC23 | Given a linked tablet where the guardian signed in through "Encargado", when they go back to the profile picker (or 15 minutes pass without use), then the guardian session is gone and the next "Encargado" asks for a full sign-in. | e2e |
| M01-AC21 | Given any link flow, then no log or Sentry event contains a link code, poll secret, device secret or device name; only link ids and device ids. | unit (logger scrubbing) + integration |

AC06-AC08 in `spec.md` are rewritten to match M01-R26, R27 and R29 when this is merged.

## Design

### API (contracts in `packages/contracts/src/m1/`, new and changed)

Modeled on the OAuth device authorization grant (RFC 8628), with the family's own guardian app as the verification page.

| Endpoint | Auth | Request → Response |
|---|---|---|
| `POST /v1/device-links` | none (rate limited per IP: 10/hour) | `{ platform, deviceModel? }` → `{ linkId, userCode, pollSecret, expiresAt, intervalSeconds }` (`DeviceLinkStart`, `DeviceLinkStartResponse`) |
| `POST /v1/device-links/:linkId/claim` | `pollSecret` in body | → `{ status: 'pending' }` · `{ status: 'approved', deviceId, deviceSecret, familyName }` (once) · `{ status: 'expired' }` (`DeviceLinkClaim`, `DeviceLinkClaimResponse`). Polling faster than `intervalSeconds` → `RATE_LIMITED`. |
| `GET /v1/device-links/by-code/:userCode` | guardian | → `{ linkId, platform, deviceModel?, requestedAt }` or `LINK_CODE_INVALID` (unknown, expired, used, all alike) |
| `POST /v1/device-links/approve` | guardian | `{ linkId, deviceName }` → `{ deviceId }`. Creates the `devices` row for the guardian's family. `LINK_CODE_INVALID` as above. 5 failed lookups per guardian in 10 minutes → `RATE_LIMITED`. |
| `POST /v1/device-links/reject` | guardian | `{ linkId }` → `204`. The link becomes `rejected`; the next poll answers `{ status: 'rejected' }` and the device shows "Su encargado no aprobó este dispositivo" with "Pedir otro código". |
| `GET /v1/device/students` (new) | device (`X-Device-Id` + device secret) | → `{ familyName, students: [{ id, name, avatarId, hasLock }] }` (`DeviceStudentList`). Feeds the picker after linking and on every app start, so a sibling added later or a lock turned on shows up without relinking. `DEVICE_REVOKED` as in BE-AUTH-06. |
| `POST /v1/devices` (changed, BE-AUTH-04) | guardian | No longer requires a guardian PIN (`guardian_pin_missing` is removed). Used only for M01-R29. |
| `POST /v1/student-sessions` (changed, BE-AUTH-05) | device | `pin` becomes optional: required (and checked with the same lockout) only when the student has a PIN set; otherwise omitted. A `pin` sent for a student without one → `VALIDATION`. |
| `PUT /v1/students/:id/pin` (changed, BE-AUTH-03) | guardian | Also accepts `{ pin: null }` to turn the profile lock off. |

New error code: `LINK_CODE_INVALID` (404). The device secret and poll secret are opaque random values (≥ 128 bits); only their SHA-256 is stored.

### Data

- New table `device_links (id, family_id null, user_code, poll_secret_hash, status 'pending'|'approved'|'claimed'|'rejected'|'expired', platform, device_model, requested_at, expires_at, approved_by_profile_id, device_id, approved_at, claimed_at)`. `family_id` is null until approval, because the requesting device belongs to no family yet; this is the one exception to "every table has `family_id`", so the table is **service-only** (RLS forced, no policies, like `pin_attempts`), cascades on family delete once set, and a job deletes rows 24 hours after `expires_at`. `user_code` is unique among pending rows. No IP address is stored; per-IP rate limits live in memory.
- `devices`: unchanged columns; the device name the guardian types lives here (it may contain a child's first name: never logged).
- `students.pin_hash`: already nullable; null means no profile lock. No migration needed for the lock.
- `profiles.pin_hash` (guardian PIN): kept for the web/no-biometrics fallback.
- New case in `supabase/tests/rls_isolation.sql`: `device_links` is not readable or writable by any authenticated role.

### UI (apps/app)

Routes added to `design.md`'s tree:

```
src/app/
  (auth)/welcome.tsx          adds "Soy estudiante / Vincular este dispositivo"
  link/
    request.tsx               code + QR + countdown, polls; "Pedir otro código"
  guardian/
    link-device.tsx           type or scan a code → confirm card → device auth → done
    settings/devices.tsx      adds "Vincular un dispositivo"
    settings/students/[id].tsx  "Candado del perfil" replaces "Cambiar PIN"
  student/
    pick-profile.tsx          adds the "Encargado" tile; skipped for one student without lock
```

- Device authentication: `expo-local-authentication` (new dependency, needs Errol's and José's OK) behind a `DeviceAuth` adapter. Approvals (M01-R24) and M01-R29 always prompt it, even if the guardian declined the M01-R21 offer. Where the device has no biometrics and no passcode (and on web), the adapter asks for the guardian PIN if one is set, and for a full sign-in if not. "Cambiar PIN del encargado" stays in Ajustes, labelled as the backup for web and for phones without a lock. *(Developer A's call.)*
- QR: the code screen renders a QR that the guardian app's own scanner reads (`expo-camera`, already used by M03); a scanned code opens `guardian/link-device` with the code filled in. Opening the QR from the phone's system camera (universal link on the app's domain, with the association files) is left for when the domain exists. *(Developer A's call.)*
- Picker data: the picker reads `GET /v1/device/students` on every start and caches the last list for offline display.
- "Modo encargado" entry: a small lock in the student home header, as on the picker, so the guardian can get in when the picker is skipped (one student, no lock).
- Web: the link flow is specified for every platform but ships **native first**; on web, `link/request` shows "Pronto podrá vincular un navegador" until the web device-secret storage decision is made (`design.md`, Risks). *(Developer A's call.)*
- The `link/request` screen is calm and large (works on a TV-sized tablet): code in the display face, characters spaced, the QR beside it on tablets and below on phones, countdown, and "Pedir otro código" when it expires.

### Security notes

- **Guessing a code is useless:** a code only becomes a device when a signed-in guardian approves it, and the device secret is only released to the holder of the poll secret, which never leaves the requesting device.
- **Phishing** (someone shows their own code and asks a guardian to "approve"): the confirmation card shows the platform and the request age, and the copy says "Apruebe solo dispositivos que tiene enfrente o que son de su familia". A wrongly approved device is visible in Ajustes and can be unlinked, which revokes its tokens (BE-AUTH-06).
- **Device passcode fallback** on the guardian's phone means a child who knows the phone passcode can reach guardian mode there. Accepted for the MVP; the guardian can keep student mode on a separate device.
- Never log codes, secrets or device names (BE-AUTH-12 extended).

### Risks and open questions

- **Contract change and backend rework (José):** BE-AUTH-04 and the guardian-PIN requirement are already built (#8); this amendment changes them and adds the device-link endpoints. Needs José's review before any code. Proposal: #8 merges as it is and B10-B14 come as follow-up PRs, so nothing built is blocked.
- **Existing frontend work for the old model:** task 9 (setup guardian PIN) is dropped; task 11 (exit with guardian PIN) becomes the "Encargado" tile (task 23); 13c "Cambiar PIN" becomes the profile lock (task 24); 13d (guardian PIN, #38) stays as the web/no-lock backup. Open drafts are reworked, not closed, once this is approved.
- **Web:** where the device secret lives on web is still undecided (`design.md`, Risks); the link flow inherits that decision.
- **New dependency:** `expo-local-authentication`.
- **Passkeys:** ask José whether Supabase Auth supports them; would let the guardian sign in with the phone's saved key instead of a password.
- **One student, no lock, picker skipped:** a sibling added later makes the picker appear; confirm this is the wanted behavior in the pilot.

## Tasks

Backend (Developer B), after approval:
- [ ] B10. Contracts: `DeviceLinkStart`, `DeviceLinkStartResponse`, `DeviceLinkClaim`, `DeviceLinkClaimResponse`, `DeviceLinkLookup`, `DeviceLinkApprove`, `DeviceLinkReject`, `DeviceStudentList`; optional `pin` in `StudentSessionRequest`; nullable pin in `StudentPinRequest`; `LINK_CODE_INVALID` — test: schema tests.
- [ ] B11. Migration `device_links` (service-only, cleanup job) + RLS isolation case — DB, test: `pnpm db:test`.
- [ ] B12. Device-link endpoints (start, claim, lookup, approve, reject) with rate limits and single release of the secret — M01-R22..R25, test: integration (AC16, AC17, AC21).
- [ ] B13. `GET /v1/device/students` with device auth — M01-R26, test: integration.
- [ ] B14. `POST /v1/devices` without guardian PIN; optional student PIN in student sessions; `pin: null` — M01-R26, R28, R29, test: integration.

Frontend (Developer A), after B10 (against mocks until B12). Numbered after the existing M01 tasks (1-14):
- [ ] 20. `DeviceAuth` adapter + guardian unlock on cold start and after 5 min — M01-R21, test: unit + Maestro (AC20).
- [ ] 21. `link/request` screen with QR, polling and the rejected/expired states — M01-R22, R23, R25, test: component + e2e (AC15, AC16).
- [ ] 22. `guardian/link-device` (type or scan, confirm card, approve or reject) — M01-R24, test: component + e2e.
- [ ] 23. Profile picker from `GET /v1/device/students`, "Encargado" tile and the lock in the student home header, single-student skip, route guard update — M01-R26, R27, test: component + e2e (AC18, AC19).
- [ ] 24. Profile lock in the child's profile; remove the PIN from the add-student form — M01-R05, R28, test: component.
- [ ] 25. "Modo estudiante en este teléfono" (last-mode start) and the new done screen — M01-R06, R29, test: e2e (AC22).
- [ ] 26. Temporary guardian session on shared linked devices — M01-R30, test: e2e (AC23).
