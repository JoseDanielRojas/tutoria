/** `DevicePlatform` in the contract (#8). */
export type DevicePlatform = 'ios' | 'android' | 'web';

export type StudentModeError = 'offline' | 'unknown';

export type SetGuardianPinResult = { ok: true } | { ok: false; error: StudentModeError };

export type PairDeviceResult =
  | { ok: true; deviceId: string; deviceSecret: string }
  /** `pinMissing`: the API answered `CONFLICT` with `reason: guardian_pin_missing` (M01-R09). */
  | { ok: false; error: StudentModeError | 'pinMissing' };

/**
 * What the student mode setup needs from the API (M01-R09, M01-R10). Task 1 wires it to the API
 * client:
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

const notWired = () => Promise.reject(new Error('Student mode API is wired in M01 task 1'));

export const pendingStudentModeApi: StudentModeApi = {
  hasGuardianPin: notWired,
  setGuardianPin: notWired,
  pairDevice: notWired,
};
