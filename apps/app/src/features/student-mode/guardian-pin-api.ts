import { appM1 } from '@/api/app';
import { offlineOrUnknown, type M1Api } from '@/api/m1';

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
 * The guardian PIN calls of the exit flow (M01-R13) and of Ajustes (M01-R15):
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

/** The guardian lockout window (BE-AUTH-10), when `PIN_LOCKED` comes without its details. */
const LOCKOUT_SECONDS = 15 * 60;

export function createGuardianPinApi(m1: M1Api): GuardianPinApi {
  return {
    async verify({ pin, deviceId }) {
      const result = await m1.verifyGuardianPin(deviceId, pin);
      if (result.ok) return { ok: true };
      const { error } = result;
      switch (error.kind) {
        case 'pinIncorrect':
          return {
            ok: false,
            error: 'pinIncorrect',
            attemptsRemaining: error.attemptsRemaining ?? 0,
          };
        case 'pinLocked':
          return { ok: false, error: 'pinLocked' };
        case 'deviceRevoked':
          return { ok: false, error: 'deviceRevoked' };
        case 'unauthorized':
          return { ok: false, error: 'sessionExpired' };
        default:
          return { ok: false, error: offlineOrUnknown(error) };
      }
    },
    async reset(pin) {
      const result = await m1.setGuardianPin({ pin });
      if (result.ok) return { ok: true };
      if (result.error.kind === 'recentAuthRequired')
        return { ok: false, error: 'recentAuthRequired' };
      return { ok: false, error: offlineOrUnknown(result.error) };
    },
    async change({ currentPin, pin }) {
      const result = await m1.setGuardianPin({ currentPin, pin });
      if (result.ok) return { ok: true };
      const { error } = result;
      if (error.kind === 'pinIncorrect') {
        return {
          ok: false,
          error: 'pinIncorrect',
          attemptsRemaining: error.attemptsRemaining ?? 0,
        };
      }
      if (error.kind === 'pinLocked') {
        return {
          ok: false,
          error: 'pinLocked',
          retryAfterSeconds: error.retryAfterSeconds ?? LOCKOUT_SECONDS,
        };
      }
      return { ok: false, error: offlineOrUnknown(error) };
    },
  };
}

export const guardianPinApi = createGuardianPinApi(appM1);
