// PIN lockouts in `pin_attempts` (DB-13: service-only table). Every query is filtered by
// family_id (DB-04). Logs carry ids and counts only (BE-AUTH-12).
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';

export type PinSubjectKind = 'student' | 'guardian';

/** 5 wrong PINs → lockout per subject + device (BE-AUTH-05, BE-AUTH-10). */
export const MAX_PIN_ATTEMPTS = 5;
/** First lockout; also the window of the guardian PIN-change limit (BE-AUTH-09). */
export const PIN_LOCKOUT_SECONDS = 15 * 60;
/**
 * Escalating lockouts (BE-AUTH-05, BE-AUTH-10): 15 min, then 1 h, then 24 h for every further
 * lockout. About 20 guesses a day instead of ~480 with a fixed 15 min lock.
 */
export const PIN_LOCKOUT_STEPS_SECONDS = [PIN_LOCKOUT_SECONDS, 60 * 60, 24 * 60 * 60] as const;
/** A subject with no lockout for this long after the last one ends starts again at step 1. */
export const PIN_LOCKOUT_DECAY_SECONDS = 24 * 60 * 60;

/** Lock duration for the n-th consecutive lockout (n ≥ 1). */
export function pinLockoutSeconds(lockoutCount: number): number {
  const steps = PIN_LOCKOUT_STEPS_SECONDS;
  const i = Math.min(Math.max(lockoutCount, 1), steps.length) - 1;
  return steps[i] ?? PIN_LOCKOUT_SECONDS;
}

/** Clears every lockout of a subject (all devices), e.g. after its PIN is (re)set. */
export async function clearLockouts(
  db: Db,
  familyId: string,
  kind: PinSubjectKind,
  subjectId: string,
): Promise<void> {
  await withServiceRole(
    db,
    { actor: 'auth', familyId, reason: 'auth.clear_lockouts' },
    (tx, scope) =>
      tx
        .deleteFrom('pin_attempts')
        .where('family_id', '=', scope.familyId ?? '')
        .where('subject_kind', '=', kind)
        .where('subject_id', '=', subjectId)
        .execute(),
  );
}

export type PinCheckResult =
  | { result: 'ok' }
  | { result: 'wrong'; failedCount: number }
  | {
      result: 'locked';
      retryAfterSeconds: number;
      failedCount: number;
      lockedNow: boolean;
      /** Consecutive lockouts of this subject on this device (escalation level). */
      lockoutCount?: number;
    };

export interface PinCheckInput {
  familyId: string;
  deviceId: string;
  kind: PinSubjectKind;
  subjectId: string;
  now: Date;
  /** Compares the submitted PIN with the stored hash. Runs while the counter row is locked. */
  verify: () => Promise<boolean>;
}

/**
 * Checks a PIN against the lockout counter in one transaction. The counter row is locked
 * (`for update`) so parallel guesses are serialized and all counted. While locked, the PIN is
 * not checked at all. An expired lock starts a fresh count of wrong PINs but keeps the lockout
 * level, so the next lockout is longer; a correct PIN resets both.
 */
export async function checkPinWithLockout(db: Db, input: PinCheckInput): Promise<PinCheckResult> {
  return withServiceRole(
    db,
    { actor: 'auth', familyId: input.familyId, reason: 'auth.pin_check' },
    async (tx, scope) => {
      const familyId = scope.familyId ?? '';
      await tx
        .insertInto('pin_attempts')
        .values({
          family_id: familyId,
          device_id: input.deviceId,
          subject_kind: input.kind,
          subject_id: input.subjectId,
        })
        .onConflict((oc) => oc.columns(['device_id', 'subject_kind', 'subject_id']).doNothing())
        .execute();
      const row = await tx
        .selectFrom('pin_attempts')
        .select(['id', 'failed_count', 'locked_until', 'lockout_count', 'last_failed_at'])
        .where('family_id', '=', familyId)
        .where('device_id', '=', input.deviceId)
        .where('subject_kind', '=', input.kind)
        .where('subject_id', '=', input.subjectId)
        .forUpdate()
        .executeTakeFirstOrThrow();

      const nowMs = input.now.getTime();
      if (row.locked_until !== null && row.locked_until.getTime() > nowMs) {
        return {
          result: 'locked',
          retryAfterSeconds: Math.ceil((row.locked_until.getTime() - nowMs) / 1000),
          failedCount: row.failed_count,
          lockedNow: false,
        };
      }
      const previous = row.locked_until === null ? row.failed_count : 0;
      // Quiet for a day since the last lock ended or the last wrong PIN: back to the first step.
      const lastActivityMs = Math.max(
        row.locked_until?.getTime() ?? 0,
        row.last_failed_at?.getTime() ?? 0,
      );
      const decayed = lastActivityMs + PIN_LOCKOUT_DECAY_SECONDS * 1000 <= nowMs;
      const lockoutCount = decayed ? 0 : row.lockout_count;

      if (await input.verify()) {
        await tx
          .updateTable('pin_attempts')
          .set({ failed_count: 0, locked_until: null, lockout_count: 0 })
          .where('id', '=', row.id)
          .execute();
        return { result: 'ok' };
      }

      const failedCount = previous + 1;
      const lock = failedCount >= MAX_PIN_ATTEMPTS;
      const nextLockoutCount = lock ? lockoutCount + 1 : lockoutCount;
      const lockSeconds = pinLockoutSeconds(nextLockoutCount);
      await tx
        .updateTable('pin_attempts')
        .set({
          failed_count: failedCount,
          locked_until: lock ? new Date(nowMs + lockSeconds * 1000) : null,
          lockout_count: nextLockoutCount,
          last_failed_at: input.now,
        })
        .where('id', '=', row.id)
        .execute();
      return lock
        ? {
            result: 'locked',
            retryAfterSeconds: lockSeconds,
            failedCount,
            lockedNow: true,
            lockoutCount: nextLockoutCount,
          }
        : { result: 'wrong', failedCount };
    },
  );
}
