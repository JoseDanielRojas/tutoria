import type { AvatarId } from '@/features/students/students-api';

import type { DevicePairing } from './device-secret';
import type { StudentSession } from './student-session';

/** `DeviceStudent` in the contract (#8): what the picker shows. */
export interface DeviceStudent {
  id: string;
  displayName: string;
  avatar: AvatarId | null;
}

export type StudentDeviceError = 'offline' | 'unknown';

export type ListDeviceStudentsResult =
  | { ok: true; students: DeviceStudent[] }
  | { ok: false; error: StudentDeviceError | 'deviceRevoked' };

export type StartStudentSessionResult =
  | { ok: true; session: StudentSession }
  | { ok: false; error: 'pinLocked'; retryAfterSeconds: number }
  | {
      ok: false;
      error: StudentDeviceError | 'pinIncorrect' | 'deviceRevoked' | 'studentPinMissing';
    };

/**
 * What a device in student mode needs from the API (M01-R11, M01-R12). The device secret
 * authenticates both calls; no guardian session is involved. Task 1 wires it to the API client:
 * - `listStudents`: **proposed** `GET /v1/devices/current/students` (device id + secret →
 *   `DeviceStudent[]`). Today the contract returns the list only once, in `PairDeviceResponse`,
 *   so this needs a contract change reviewed by both developers.
 * - `startSession`: `POST /v1/student-sessions` (`StudentSessionRequest` →
 *   `StudentSessionResponse`). Errors: `PIN_INCORRECT` → `pinIncorrect` (the student never sees
 *   `attemptsRemaining`), `PIN_LOCKED` → `pinLocked` with `details.retryAfterSeconds`,
 *   `DEVICE_REVOKED` → `deviceRevoked`, `CONFLICT student_pin_missing` → `studentPinMissing`.
 * PINs, secrets and tokens are never logged.
 */
export interface StudentDeviceApi {
  listStudents(pairing: DevicePairing): Promise<ListDeviceStudentsResult>;
  startSession(request: {
    pairing: DevicePairing;
    studentId: string;
    pin: string;
  }): Promise<StartStudentSessionResult>;
}

const notWired = () => Promise.reject(new Error('Student device API is wired in M01 task 1'));

export const pendingStudentDeviceApi: StudentDeviceApi = {
  listStudents: notWired,
  startSession: notWired,
};
