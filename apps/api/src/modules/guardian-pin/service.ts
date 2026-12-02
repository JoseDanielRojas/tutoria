import type { GuardianPinRequest } from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import type { ApiDeps } from '../../deps.ts';
import type { GuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { hashPin, verifyPin } from '../../lib/pin.ts';
import { assertPinAccepted, wrongPin } from '../auth/pin-result.ts';
import {
  checkPinWithLockout,
  clearLockouts,
  MAX_PIN_ATTEMPTS,
  PIN_LOCKOUT_SECONDS,
} from '../auth/privileged/lockouts.ts';
import type { Tx } from '../students/repo.ts';

/** A sign-in this recent allows changing the PIN without `currentPin` (BE-AUTH-09). */
export const RECENT_AUTH_SECONDS = 5 * 60;

async function ownPinHash(tx: Tx, auth: GuardianAuth): Promise<string | null> {
  const row = await tx
    .selectFrom('profiles')
    .select('pin_hash')
    .where('id', '=', auth.profileId)
    .executeTakeFirst();
  if (!row) throw new AppError('UNAUTHORIZED');
  return row.pin_hash;
}

/**
 * `PUT /v1/me/pin` [BE-AUTH-09]. First set needs only the session. A change needs `currentPin`
 * (limited to 5 tries per 15 min per guardian) or a sign-in ≤ 5 min ago ("Olvidé mi PIN").
 * A wrong `currentPin` is `PIN_INCORRECT`. Clears the guardian's lockouts on every device.
 */
export async function setGuardianPin(
  api: ApiDeps,
  auth: GuardianAuth,
  body: GuardianPinRequest,
): Promise<void> {
  const existing = await withUserContext(api.db, auth.claims, (tx) => ownPinHash(tx, auth));
  if (existing !== null) {
    if (body.currentPin !== undefined) {
      const limitKey = `guardian-pin-change:${auth.profileId}`;
      const limit = await api.rateLimiter.consume(
        limitKey,
        MAX_PIN_ATTEMPTS,
        PIN_LOCKOUT_SECONDS * 1000,
      );
      if (!limit.allowed) {
        throw new AppError('PIN_LOCKED', undefined, 'PIN locked', {
          retryAfterSeconds: limit.retryAfterSeconds,
        });
      }
      if (!(await verifyPin(existing, body.currentPin))) {
        api.logger.info({ profileId: auth.profileId }, 'guardian pin change rejected');
        throw wrongPin(limit.remaining);
      }
      await api.rateLimiter.reset(limitKey);
    } else {
      const ageSeconds = Math.floor(api.now().getTime() / 1000) - auth.signedInAt;
      if (ageSeconds > RECENT_AUTH_SECONDS) throw new AppError('RECENT_AUTH_REQUIRED');
    }
  }

  const pinHash = await hashPin(body.pin);
  await withUserContext(api.db, auth.claims, (tx) =>
    tx
      .updateTable('profiles')
      .set({ pin_hash: pinHash })
      .where('id', '=', auth.profileId)
      .execute(),
  );
  await clearLockouts(api.db, auth.familyId, 'guardian', auth.profileId);
  api.logger.info({ profileId: auth.profileId, firstSet: existing === null }, 'guardian pin set');
}

/**
 * `POST /v1/me/pin/verify` [BE-AUTH-10] on a paired device (`X-Device-Id`). 5 wrong attempts
 * lock that profile on that device for 15 minutes.
 */
export async function verifyGuardianPin(
  api: ApiDeps,
  auth: GuardianAuth,
  deviceId: string,
  pin: string,
): Promise<void> {
  const { pinHash, device } = await withUserContext(api.db, auth.claims, async (tx) => ({
    pinHash: await ownPinHash(tx, auth),
    device: await tx
      .selectFrom('devices')
      .select(['id', 'revoked_at'])
      .where('id', '=', deviceId)
      .executeTakeFirst(),
  }));
  if (!device) throw new AppError('NOT_FOUND', undefined, 'Unknown device');
  if (device.revoked_at !== null) throw new AppError('DEVICE_REVOKED');
  if (pinHash === null) {
    throw new AppError('CONFLICT', undefined, 'Guardian PIN not set', {
      reason: 'guardian_pin_missing',
    });
  }
  const result = await checkPinWithLockout(api.db, {
    familyId: auth.familyId,
    deviceId,
    kind: 'guardian',
    subjectId: auth.profileId,
    now: api.now(),
    verify: () => verifyPin(pinHash, pin),
  });
  assertPinAccepted(api.logger, result, {
    deviceId,
    subjectKind: 'guardian',
    subjectId: auth.profileId,
  });
}
