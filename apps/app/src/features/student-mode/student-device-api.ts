import { appM1 } from '@/api/app';
import { offlineOrUnknown, type M1Api } from '@/api/m1';
import type { AvatarId } from '@/features/students/students-api';

import type { DevicePairing } from './device-secret';
import type { StudentSession } from './student-session';

/** `DeviceStudent` in the contract: what the picker shows. */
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
 * authenticates both calls; no guardian session is involved:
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

/** A `PIN_LOCKED` without its details still shows a wait, the shortest one. */
const UNKNOWN_WAIT_SECONDS = 60;

/**
 * `startSession` maps the contract errors; the caller stores the session. `listStudents` rejects
 * until the contract has an endpoint for it (see above).
 */
export function createStudentDeviceApi(m1: M1Api): StudentDeviceApi {
  return {
    listStudents: () =>
      Promise.reject(new Error('GET /v1/devices/current/students is not in the contract yet')),
    async startSession({ pairing, studentId, pin }) {
      const result = await m1.startStudentSession({ ...pairing, studentId, pin });
      if (result.ok) return { ok: true, session: result.data };
      const { error } = result;
      switch (error.kind) {
        case 'pinIncorrect':
          return { ok: false, error: 'pinIncorrect' };
        case 'pinLocked':
          return {
            ok: false,
            error: 'pinLocked',
            retryAfterSeconds: error.retryAfterSeconds ?? UNKNOWN_WAIT_SECONDS,
          };
        case 'deviceRevoked':
          return { ok: false, error: 'deviceRevoked' };
        case 'conflict':
          if (error.reason === 'student_pin_missing')
            return { ok: false, error: 'studentPinMissing' };
          return { ok: false, error: 'unknown' };
        default:
          return { ok: false, error: offlineOrUnknown(error) };
      }
    },
  };
}

export const studentDeviceApi = createStudentDeviceApi(appM1);
