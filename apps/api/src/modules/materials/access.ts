import type { ConsentType } from '@tutoria/contracts';
import type { ApiDeps } from '../../deps.ts';
import type { GuardianAuth, StudentAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { requireStudentConsents } from '../consents/service.ts';
import type { Tx } from '../students/repo.ts';

export type MemberAuth = GuardianAuth | StudentAuth;

/**
 * Consents per kind of access [BE-X-05]. Reading or editing a student's curriculum and
 * materials needs `minor_profile`; anything that sends the student's material to the AI
 * (upload for a material, create, confirm → embed) also needs `ai_processing`.
 */
export const READ_CONSENTS: readonly ConsentType[] = ['minor_profile'];
export const AI_CONSENTS: readonly ConsentType[] = ['minor_profile', 'ai_processing'];

/** Students act on their own data only; another student id is `NOT_FOUND`. */
export function assertSelf(auth: MemberAuth, studentId: string): void {
  if (auth.kind === 'student' && auth.studentId !== studentId) throw new AppError('NOT_FOUND');
}

/** The student must be visible under the caller's claims (RLS: own family / self). */
export async function assertStudentVisible(tx: Tx, studentId: string): Promise<void> {
  const row = await tx
    .selectFrom('students')
    .select('id')
    .where('id', '=', studentId)
    .executeTakeFirst();
  if (!row) throw new AppError('NOT_FOUND');
}

export function requireConsents(
  api: ApiDeps,
  auth: MemberAuth,
  studentId: string,
  types: readonly ConsentType[],
): Promise<void> {
  return requireStudentConsents(api, auth.familyId, studentId, types);
}
