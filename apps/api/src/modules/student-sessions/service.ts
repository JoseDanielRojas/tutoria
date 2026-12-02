import type {
  StudentRefreshRequest,
  StudentSessionRequest,
  StudentSessionResponse,
} from '@tutoria/contracts';
import type { ApiDeps } from '../../deps.ts';
import { signStudentToken } from '../../lib/auth/student-token.ts';
import { AppError } from '../../lib/errors.ts';
import { opaqueSecretMatches, verifyPin } from '../../lib/pin.ts';
import { assertPinAccepted } from '../auth/pin-result.ts';
import { checkPinWithLockout } from '../auth/privileged/lockouts.ts';
import {
  findDevice,
  findStudentPin,
  issueRefreshToken,
  rotateRefreshToken,
  type IssuedRefreshToken,
  type SessionSubject,
} from '../auth/privileged/student-sessions.ts';
import { requireStudentConsents } from '../consents/service.ts';

async function sessionResponse(
  api: ApiDeps,
  subject: SessionSubject,
  refresh: IssuedRefreshToken,
  now: Date,
): Promise<StudentSessionResponse> {
  const access = await signStudentToken(api.auth.studentKeys, subject, now);
  return {
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt.toISOString(),
    refreshToken: refresh.token,
    refreshTokenExpiresAt: refresh.expiresAt.toISOString(),
    studentId: subject.studentId,
  };
}

/**
 * `POST /v1/student-sessions` [BE-AUTH-05]: device secret + student PIN → 15 min access token
 * and a refresh token. Wrong PIN → `PIN_INCORRECT` (same answer whatever the PIN length);
 * 5 wrong → `PIN_LOCKED` for 15 min per student + device; unknown, wrong-secret or revoked
 * device → `DEVICE_REVOKED`.
 */
export async function startStudentSession(
  api: ApiDeps,
  body: StudentSessionRequest,
): Promise<StudentSessionResponse> {
  const now = api.now();
  const device = await findDevice(api.db, body.deviceId);
  // An unknown device, a wrong secret and a revoked device all mean "this device is not linked"
  // for the app (M01-R14): same code, so the answer reveals nothing about which one it was.
  if (!device || !opaqueSecretMatches(body.deviceSecret, device.secretHash) || device.revoked) {
    throw new AppError('DEVICE_REVOKED');
  }

  const student = await findStudentPin(api.db, device.familyId, body.studentId);
  if (!student) throw new AppError('NOT_FOUND');
  // BE-X-05: no student profile use without the minor_profile consent.
  await requireStudentConsents(api, device.familyId, body.studentId, ['minor_profile']);
  const pinHash = student.pinHash;
  if (pinHash === null) {
    throw new AppError('CONFLICT', undefined, 'Student PIN not set', {
      reason: 'student_pin_missing',
    });
  }

  const result = await checkPinWithLockout(api.db, {
    familyId: device.familyId,
    deviceId: device.id,
    kind: 'student',
    subjectId: body.studentId,
    now,
    verify: () => verifyPin(pinHash, body.pin),
  });
  assertPinAccepted(api.logger, result, {
    deviceId: device.id,
    subjectKind: 'student',
    subjectId: body.studentId,
  });

  const subject = { familyId: device.familyId, deviceId: device.id, studentId: body.studentId };
  const refresh = await issueRefreshToken(api.db, subject, now);
  api.logger.info(subject, 'student session started');
  return sessionResponse(api, subject, refresh, now);
}

/** `POST /v1/student-sessions/refresh` [BE-AUTH-06]: single-use rotation. */
export async function refreshStudentSession(
  api: ApiDeps,
  body: StudentRefreshRequest,
): Promise<StudentSessionResponse> {
  const now = api.now();
  const rotated = await rotateRefreshToken(api.db, body.refreshToken, now);
  switch (rotated.result) {
    case 'ok':
      return sessionResponse(api, rotated.subject, rotated.refresh, now);
    case 'device_revoked':
      throw new AppError('DEVICE_REVOKED');
    case 'reused':
      api.logger.warn(rotated.subject ?? {}, 'student refresh token reused; chain revoked');
      throw new AppError('UNAUTHORIZED');
    case 'invalid':
      throw new AppError('UNAUTHORIZED');
  }
}
