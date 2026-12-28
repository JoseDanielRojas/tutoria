// Privileged identity lookups that must run before user claims exist [BE-X-03].
// Service role (DB-04): every query here is filtered by the verified token subject and, when
// known, by family_id. Returns ids and flags only.
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';

export interface ResolvedProfile {
  profileId: string;
  familyId: string | null;
  role: 'guardian' | 'admin';
}

/** Profile of a verified Supabase user (`auth_user_id = sub`), or null before onboarding. */
export async function findProfileByAuthUser(
  db: Db,
  authUserId: string,
): Promise<ResolvedProfile | null> {
  const row = await withServiceRole(
    db,
    { actor: 'auth', familyId: null, reason: 'auth.resolve_profile' },
    (tx) =>
      tx
        .selectFrom('profiles')
        .select(['id', 'family_id', 'role'])
        .where('auth_user_id', '=', authUserId)
        .executeTakeFirst(),
  );
  if (!row) return null;
  if (row.role === 'student') return null; // impossible by check constraint
  return { profileId: row.id, familyId: row.family_id, role: row.role };
}

export type StudentDeviceStatus = 'active' | 'revoked' | 'unknown';

/**
 * Whether a student token is still backed by a non-revoked device of the family and an
 * existing student (BE-AUTH-06: revoking a device revokes the student tokens on it).
 */
export async function studentDeviceStatus(
  db: Db,
  input: { familyId: string; deviceId: string; studentId: string },
): Promise<StudentDeviceStatus> {
  return withServiceRole(
    db,
    { actor: 'auth', familyId: input.familyId, reason: 'auth.student_device' },
    async (tx, scope) => {
      const familyId = scope.familyId ?? '';
      const device = await tx
        .selectFrom('devices')
        .select(['revoked_at'])
        .where('id', '=', input.deviceId)
        .where('family_id', '=', familyId)
        .executeTakeFirst();
      if (!device) return 'unknown';
      if (device.revoked_at !== null) return 'revoked';
      const student = await tx
        .selectFrom('students')
        .select('id')
        .where('id', '=', input.studentId)
        .where('family_id', '=', familyId)
        .executeTakeFirst();
      return student ? 'active' : 'unknown';
    },
  );
}
