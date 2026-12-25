import {
  STUDENT_CONSENT_TYPES,
  type CreateStudentRequest,
  type Student,
  type UpdateStudentRequest,
} from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import type { ApiDeps } from '../../deps.ts';
import type { GuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { PG, pgErrorCode } from '../../lib/pg-errors.ts';
import { hashPin } from '../../lib/pin.ts';
import type { ConsentEvidence } from '../../lib/request-meta.ts';
import { clearLockouts } from '../auth/privileged/lockouts.ts';
import { storeStudentPinHash, storeStudentPinHashInTx } from '../auth/privileged/pins.ts';
import { validateGrants } from '../consents/pending.ts';
import { insertConsents } from '../consents/repo.ts';
import { listStudents, type Tx } from './repo.ts';

/** Calendar year in the family's timezone (BE-X-09), used as `student_subjects.school_year`. */
async function currentSchoolYear(tx: Tx, familyId: string, now: Date): Promise<number> {
  const family = await tx
    .selectFrom('families')
    .select('timezone')
    .where('id', '=', familyId)
    .executeTakeFirstOrThrow();
  const year = new Intl.DateTimeFormat('en-US', {
    timeZone: family.timezone,
    year: 'numeric',
  }).format(now);
  return Number(year);
}

async function replaceSubjects(
  tx: Tx,
  auth: GuardianAuth,
  studentId: string,
  subjectIds: readonly string[],
  now: Date,
): Promise<void> {
  const schoolYear = await currentSchoolYear(tx, auth.familyId, now);
  await tx
    .deleteFrom('student_subjects')
    .where('student_id', '=', studentId)
    .where('school_year', '=', schoolYear)
    .execute();
  const unique = [...new Set(subjectIds)];
  if (unique.length === 0) return;
  await tx
    .insertInto('student_subjects')
    .values(
      unique.map((subjectId) => ({
        student_id: studentId,
        family_id: auth.familyId,
        subject_id: subjectId,
        school_year: schoolYear,
      })),
    )
    .execute();
}

/** Unknown school or subject ids (FK) are a client error. */
function mapWriteError(err: unknown): never {
  if (pgErrorCode(err) === PG.foreignKeyViolation) {
    throw new AppError('VALIDATION', undefined, 'Unknown reference', [
      { path: [], code: 'unknown_reference' },
    ]);
  }
  throw err;
}

async function getStudentTx(tx: Tx, id: string): Promise<Student> {
  const student = (await listStudents(tx, id))[0];
  if (!student) throw new AppError('NOT_FOUND');
  return student;
}

export function listFamilyStudents(api: ApiDeps, auth: GuardianAuth): Promise<Student[]> {
  return withUserContext(api.db, auth.claims, (tx) => listStudents(tx));
}

export function getStudent(api: ApiDeps, auth: GuardianAuth, id: string): Promise<Student> {
  return withUserContext(api.db, auth.claims, (tx) => getStudentTx(tx, id));
}

/**
 * `POST /v1/students` [BE-AUTH-02]: student + its consents (+ subjects, + optional PIN hash) in
 * one transaction.
 */
export async function createStudent(
  api: ApiDeps,
  auth: GuardianAuth,
  body: CreateStudentRequest,
  evidence: ConsentEvidence,
): Promise<Student> {
  validateGrants(body.consents, STUDENT_CONSENT_TYPES);
  if (!body.consents.some((g) => g.type === 'minor_profile' && g.granted)) {
    throw new AppError('CONSENT_REQUIRED', undefined, 'minor_profile consent required', {
      consent: 'minor_profile',
      studentId: null,
    });
  }
  // Hash before opening the transaction: argon2id is slow and needs no DB.
  const pinHash = body.pin === undefined ? null : await hashPin(body.pin);
  const student = await withUserContext(api.db, auth.claims, async (tx) => {
    const { id } = await tx
      .insertInto('students')
      .values({
        family_id: auth.familyId,
        display_name: body.displayName,
        birth_date: body.birthDate,
        grade: body.grade,
        level: body.level,
        school_id: body.schoolId ?? null,
        school_name: body.schoolId == null ? (body.schoolName ?? null) : null,
        primary_language: body.primaryLanguage ?? 'es',
        interests: body.interests,
        interest_other: body.interestOther ?? null,
        preferences: JSON.stringify(body.preferences ?? {}),
        avatar: body.avatar,
        weekly_goal_minutes: body.weeklyGoalMinutes ?? null,
      })
      .returning('id')
      .executeTakeFirstOrThrow()
      .catch(mapWriteError);
    // `pin_hash` is server-only (DB-16): same transaction, privileged statement.
    if (pinHash !== null && !(await storeStudentPinHashInTx(tx, auth.familyId, id, pinHash))) {
      throw new AppError('INTERNAL', undefined, 'Student PIN not stored');
    }
    await insertConsents(
      tx,
      body.consents.map((g) => ({
        familyId: auth.familyId,
        studentId: id,
        type: g.type,
        version: g.version,
        granted: g.granted,
        grantedBy: auth.profileId,
        ...evidence,
      })),
    );
    if (body.subjectIds) {
      await replaceSubjects(tx, auth, id, body.subjectIds, api.now()).catch(mapWriteError);
    }
    return getStudentTx(tx, id);
  });
  if (pinHash !== null) {
    api.logger.info({ studentId: student.id, familyId: auth.familyId }, 'student pin set');
  }
  return student;
}

/** `PATCH /v1/students/:id`. Another family's student is `NOT_FOUND` (RLS). */
export function updateStudent(
  api: ApiDeps,
  auth: GuardianAuth,
  id: string,
  body: UpdateStudentRequest,
): Promise<Student> {
  return withUserContext(api.db, auth.claims, async (tx) => {
    await getStudentTx(tx, id);
    const patch = {
      ...(body.displayName === undefined ? {} : { display_name: body.displayName }),
      ...(body.birthDate === undefined ? {} : { birth_date: body.birthDate }),
      ...(body.grade === undefined ? {} : { grade: body.grade }),
      ...(body.level === undefined ? {} : { level: body.level }),
      // One school field at a time (DB-17): setting one clears the other.
      ...(body.schoolId === undefined ? {} : { school_id: body.schoolId }),
      ...(body.schoolId == null ? {} : { school_name: null }),
      ...(body.schoolName === undefined ? {} : { school_name: body.schoolName }),
      ...(body.schoolName == null ? {} : { school_id: null }),
      ...(body.primaryLanguage === undefined ? {} : { primary_language: body.primaryLanguage }),
      ...(body.interests === undefined ? {} : { interests: body.interests }),
      ...(body.interestOther === undefined ? {} : { interest_other: body.interestOther }),
      ...(body.preferences === undefined ? {} : { preferences: JSON.stringify(body.preferences) }),
      ...(body.avatar === undefined ? {} : { avatar: body.avatar }),
      ...(body.weeklyGoalMinutes === undefined
        ? {}
        : { weekly_goal_minutes: body.weeklyGoalMinutes }),
    };
    if (Object.keys(patch).length > 0) {
      await tx
        .updateTable('students')
        .set(patch)
        .where('id', '=', id)
        .execute()
        .catch(mapWriteError);
    }
    if (body.subjectIds) {
      await replaceSubjects(tx, auth, id, body.subjectIds, api.now()).catch(mapWriteError);
    }
    return getStudentTx(tx, id);
  });
}

/** `PUT /v1/students/:id/pin` [BE-AUTH-03]: argon2id hash, then clear that student's lockouts. */
export async function setStudentPin(
  api: ApiDeps,
  auth: GuardianAuth,
  id: string,
  pin: string,
): Promise<void> {
  const pinHash = await hashPin(pin);
  // `pin_hash` is server-only (DB-16): written via the privileged path, scoped to the family.
  if (!(await storeStudentPinHash(api.db, auth.familyId, id, pinHash))) {
    throw new AppError('NOT_FOUND');
  }
  await clearLockouts(api.db, auth.familyId, 'student', id);
  api.logger.info({ studentId: id, familyId: auth.familyId }, 'student pin set');
}
