// PIN lockouts in `pin_attempts` (DB-13: service-only table). Every query is filtered by
// family_id (DB-04). Logs carry ids and counts only (BE-AUTH-12).
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';

export type PinSubjectKind = 'student' | 'guardian';

/** 5 wrong PINs → 15 min lockout per subject + device (BE-AUTH-05, BE-AUTH-10). */
export const MAX_PIN_ATTEMPTS = 5;
export const PIN_LOCKOUT_SECONDS = 15 * 60;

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
  | { result: 'locked'; retryAfterSeconds: number; failedCount: number; lockedNow: boolean };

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
 * not checked at all. An expired lock starts a fresh count.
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
        .select(['id', 'failed_count', 'locked_until'])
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

      if (await input.verify()) {
        await tx
          .updateTable('pin_attempts')
          .set({ failed_count: 0, locked_until: null })
          .where('id', '=', row.id)
          .execute();
        return { result: 'ok' };
      }

      const failedCount = previous + 1;
      const lock = failedCount >= MAX_PIN_ATTEMPTS;
      await tx
        .updateTable('pin_attempts')
        .set({
          failed_count: failedCount,
          locked_until: lock ? new Date(nowMs + PIN_LOCKOUT_SECONDS * 1000) : null,
        })
        .where('id', '=', row.id)
        .execute();
      return lock
        ? { result: 'locked', retryAfterSeconds: PIN_LOCKOUT_SECONDS, failedCount, lockedNow: true }
        : { result: 'wrong', failedCount };
    },
  );
}
