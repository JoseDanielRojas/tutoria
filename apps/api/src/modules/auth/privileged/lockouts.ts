// PIN lockouts in `pin_attempts` (DB-13: service-only table). Every query is filtered by
// family_id (DB-04). Logs carry ids and counts only (BE-AUTH-12).
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';

export type PinSubjectKind = 'student' | 'guardian';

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
