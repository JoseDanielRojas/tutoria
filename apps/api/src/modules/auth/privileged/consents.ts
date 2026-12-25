// Consent state for students (BE-X-05): students cannot read `consents` under RLS, so the
// check runs with the service role, filtered by family_id and student_id (DB-04).
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import { toConsentRows } from '../../consents/repo.ts';
import type { CurrentConsentRow } from '../../consents/pending.ts';

/** Latest decisions for the family-level consents and for one student. */
export async function consentsForStudent(
  db: Db,
  familyId: string,
  studentId: string,
): Promise<CurrentConsentRow[]> {
  const rows = await withServiceRole(
    db,
    { actor: 'auth', familyId, reason: 'auth.student_consents' },
    (tx, scope) =>
      tx
        .selectFrom('current_consents')
        .select(['consent_type', 'student_id', 'document_version', 'granted', 'created_at'])
        .where('family_id', '=', scope.familyId ?? '')
        .where((eb) => eb.or([eb('student_id', '=', studentId), eb('student_id', 'is', null)]))
        .execute(),
  );
  return toConsentRows(rows);
}
