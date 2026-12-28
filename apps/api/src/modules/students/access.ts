// Access to one student's data for endpoints shared by guardians and students (BE-X-05).
import { withUserContext, type UserClaims } from '@tutoria/db';
import type { ApiDeps } from '../../deps.ts';
import type { AuthContext } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { requireStudentConsents } from '../consents/service.ts';

/**
 * A student of the caller: guardians any student of the family, students only themselves
 * (another student is `NOT_FOUND`). Requires the student's `minor_profile` consent.
 */
export async function assertStudentAccess(
  api: ApiDeps,
  auth: AuthContext,
  studentId: string,
): Promise<{ familyId: string; claims: UserClaims }> {
  if (auth.kind === 'student') {
    if (auth.studentId !== studentId) throw new AppError('NOT_FOUND');
    await requireStudentConsents(api, auth.familyId, studentId, ['minor_profile']);
    return { familyId: auth.familyId, claims: auth.claims };
  }
  if (auth.kind !== 'guardian') throw new AppError('FORBIDDEN');
  const found = await withUserContext(api.db, auth.claims, (tx) =>
    tx.selectFrom('students').select('id').where('id', '=', studentId).executeTakeFirst(),
  );
  if (!found) throw new AppError('NOT_FOUND');
  await requireStudentConsents(api, auth.familyId, studentId, ['minor_profile']);
  return { familyId: auth.familyId, claims: auth.claims };
}
