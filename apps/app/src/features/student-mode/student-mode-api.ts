import type { DevicePlatform } from '@tutoria/contracts';

import { appM1 } from '@/api/app';
import { dataOf, offlineOrUnknown, type M1Api } from '@/api/m1';

/** `DevicePlatform` in the contract. */
export type { DevicePlatform };

export type StudentModeError = 'offline' | 'unknown';

export type SetGuardianPinResult = { ok: true } | { ok: false; error: StudentModeError };

export type PairDeviceResult =
  | { ok: true; deviceId: string; deviceSecret: string }
  /** `pinMissing`: the API answered `CONFLICT` with `reason: guardian_pin_missing` (M01-R09). */
  | { ok: false; error: StudentModeError | 'pinMissing' };

/**
 * What the student mode setup needs from the API (M01-R09, M01-R10):
 * - `hasGuardianPin` reads `GuardianProfile.hasPin` from `GET /v1/me`;
 * - `setGuardianPin` is `PUT /v1/me/pin` (`GuardianPinRequest`, no `currentPin` the first time);
 * - `pairDevice` is `POST /v1/devices` (`PairDeviceRequest` → `PairDeviceResponse`).
 * The PIN and the device secret are never logged.
 */
export interface StudentModeApi {
  hasGuardianPin(): Promise<boolean>;
  setGuardianPin(pin: string): Promise<SetGuardianPinResult>;
  pairDevice(request: { name: string; platform: DevicePlatform }): Promise<PairDeviceResult>;
}

export function createStudentModeApi(m1: M1Api): StudentModeApi {
  return {
    hasGuardianPin: async () => (await dataOf(m1.guardianMe())).profile?.hasPin ?? false,
    async setGuardianPin(pin) {
      const result = await m1.setGuardianPin({ pin });
      return result.ok ? { ok: true } : { ok: false, error: offlineOrUnknown(result.error) };
    },
    async pairDevice(request) {
      const result = await m1.pairDevice(request);
      if (result.ok) {
        return { ok: true, deviceId: result.data.deviceId, deviceSecret: result.data.deviceSecret };
      }
      const { error } = result;
      if (error.kind === 'conflict' && error.reason === 'guardian_pin_missing') {
        return { ok: false, error: 'pinMissing' };
      }
      return { ok: false, error: offlineOrUnknown(error) };
    },
  };
}

export const studentModeApi = createStudentModeApi(appM1);
