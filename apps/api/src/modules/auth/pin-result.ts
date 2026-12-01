import { AppError } from '../../lib/errors.ts';
import type { Logger } from '../../lib/logger.ts';
import type { PinCheckResult, PinSubjectKind } from './privileged/lockouts.ts';

/**
 * Maps a lockout-aware PIN check to the API result [BE-AUTH-05, BE-AUTH-10, BE-AUTH-12]:
 * wrong → `UNAUTHORIZED`, locked → `PIN_LOCKED` with `retryAfterSeconds`. Logs ids and counts
 * only, never the PIN.
 */
export function assertPinAccepted(
  logger: Logger,
  result: PinCheckResult,
  ids: { deviceId: string; subjectKind: PinSubjectKind; subjectId: string },
): void {
  if (result.result === 'ok') return;
  if (result.result === 'locked') {
    if (result.lockedNow) logger.info({ ...ids, failedCount: result.failedCount }, 'pin lockout');
    throw new AppError('PIN_LOCKED', undefined, 'PIN locked', {
      retryAfterSeconds: result.retryAfterSeconds,
    });
  }
  logger.info({ ...ids, failedCount: result.failedCount }, 'pin rejected');
  throw new AppError('UNAUTHORIZED', undefined, 'Wrong PIN');
}
