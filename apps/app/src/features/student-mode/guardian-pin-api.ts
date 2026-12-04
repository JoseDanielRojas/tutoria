export type VerifyGuardianPinResult =
  | { ok: true }
  /** `PIN_INCORRECT` (422) with `details.attemptsRemaining`. */
  | { ok: false; error: 'pinIncorrect'; attemptsRemaining: number }
  /**
   * - `pinLocked`: `PIN_LOCKED` (429), the 5th wrong attempt; the guardian signs in again.
   * - `deviceRevoked`: `DEVICE_REVOKED` (401); the device leaves student mode (M01-R14).
   * - `sessionExpired`: `UNAUTHORIZED` (401) after the client's refresh; the guardian signs in.
   */
  | { ok: false; error: 'pinLocked' | 'deviceRevoked' | 'sessionExpired' | 'offline' | 'unknown' };

export type ResetGuardianPinResult =
  | { ok: true }
  /** `RECENT_AUTH_REQUIRED` (403): the sign-in is more than 5 minutes old (BE-AUTH-09). */
  | { ok: false; error: 'recentAuthRequired' | 'offline' | 'unknown' };

export type ChangeGuardianPinResult =
  | { ok: true }
  /** `PIN_INCORRECT` (422): the current PIN is wrong; `details.attemptsRemaining`. */
  | { ok: false; error: 'pinIncorrect'; attemptsRemaining: number }
  /** `PIN_LOCKED` (429): 5 wrong current PINs in 15 minutes; `details.retryAfterSeconds`. */
  | { ok: false; error: 'pinLocked'; retryAfterSeconds: number }
  | { ok: false; error: 'offline' | 'unknown' };

/**
 * The guardian PIN calls of the exit flow (M01-R13) and of Ajustes (M01-R15). Task 1 wires them to the API client:
 * - `verify` is `POST /v1/me/pin/verify` (`GuardianPinVerify`) with the paired device id in the
 *   `X-Device-Id` header (BE-AUTH-10);
 * - `reset` is `PUT /v1/me/pin` (`GuardianPinRequest`) without `currentPin`, which the API allows
 *   within 5 minutes of a sign-in (BE-AUTH-09) and which clears the guardian's lockouts;
 * - `change` is `PUT /v1/me/pin` with `currentPin` (Ajustes, BE-AUTH-09).
 * The PIN is never logged or stored.
 */
export interface GuardianPinApi {
  verify(request: { pin: string; deviceId: string }): Promise<VerifyGuardianPinResult>;
  reset(pin: string): Promise<ResetGuardianPinResult>;
  change(request: { currentPin: string; pin: string }): Promise<ChangeGuardianPinResult>;
}

const notWired = () => Promise.reject(new Error('Guardian PIN API is wired in M01 task 1'));

export const pendingGuardianPinApi: GuardianPinApi = {
  verify: notWired,
  reset: notWired,
  change: notWired,
};
