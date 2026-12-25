import { AppError } from '../../lib/errors.ts';
import type { Logger } from '../../lib/logger.ts';
import {
  MAX_PIN_ATTEMPTS,
  type PinCheckResult,
  type PinSubjectKind,
} from './privileged/lockouts.ts';

/**
 * Maps a lockout-aware PIN check to the API result [BE-AUTH-05, BE-AUTH-10, BE-AUTH-12]:
 * wrong → `PIN_INCORRECT` (422) with `attemptsRemaining`, locked → `PIN_LOCKED` with `retryAfterSeconds`. Logs ids and counts
 * only, never the PIN.
 */
export function assertPinAccepted(
  logger: Logger,
  result: PinCheckResult,
  ids: { deviceId: string; subjectKind: PinSubjectKind; subjectId: string },
): void {
  if (result.result === 'ok') return;
  if (result.result === 'locked') {
    if (result.lockedNow) {
      logger.info(
        { ...ids, failedCount: result.failedCount, lockoutCount: result.lockoutCount },
        'pin lockout',
      );
    }
    throw new AppError('PIN_LOCKED', undefined, 'PIN locked', {
      retryAfterSeconds: result.retryAfterSeconds,
    });
  }
  logger.info({ ...ids, failedCount: result.failedCount }, 'pin rejected');
  throw wrongPin(MAX_PIN_ATTEMPTS - result.failedCount);
}

/** `PIN_INCORRECT` [BE-X-04]: never `UNAUTHORIZED`, so the app keeps the session. */
export function wrongPin(attemptsRemaining: number): AppError {
  return new AppError('PIN_INCORRECT', undefined, 'Wrong PIN', {
    attemptsRemaining: Math.max(0, attemptsRemaining),
  });
}
