import type { ConsentRequest, ConsentState, ConsentType } from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import type { ApiDeps } from '../../deps.ts';
import type { GuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import type { ConsentEvidence } from '../../lib/request-meta.ts';
import { consentsForStudent } from '../auth/privileged/consents.ts';
import { currentVersion } from './legal.ts';
import { hasConsent, isStudentConsent, type CurrentConsentRow } from './pending.ts';
import { currentConsents, insertConsents } from './repo.ts';

function toState(row: CurrentConsentRow): ConsentState {
  return {
    type: row.consent_type,
    studentId: row.student_id,
    version: row.document_version,
    granted: row.granted,
    decidedAt: row.created_at.toISOString(),
    currentVersion: currentVersion(row.consent_type),
  };
}

/** `GET /v1/consents` [BE-AUTH-08]: latest decision per (student, type) of the family. */
export async function listConsents(api: ApiDeps, auth: GuardianAuth): Promise<ConsentState[]> {
  const rows = await withUserContext(api.db, auth.claims, (tx) => currentConsents(tx));
  return rows.map(toState);
}

/**
 * `POST /v1/consents` [BE-AUTH-08, DB-10]: appends a grant or a revocation (`granted: false`).
 * Student consents need a `studentId` of the family; account consents must not have one.
 */
export async function recordConsent(
  api: ApiDeps,
  auth: GuardianAuth,
  body: ConsentRequest,
  evidence: ConsentEvidence,
): Promise<ConsentState> {
  const forStudent = isStudentConsent(body.type);
  if (forStudent !== (body.studentId !== undefined)) {
    throw new AppError('VALIDATION', undefined, 'studentId does not match the consent type', [
      { path: ['studentId'], code: forStudent ? 'required' : 'not_allowed' },
    ]);
  }
  if (body.version !== currentVersion(body.type)) {
    throw new AppError('VALIDATION', undefined, 'Outdated consent version', [
      { path: ['version'], code: 'outdated_version' },
    ]);
  }
  const studentId = body.studentId ?? null;
  return withUserContext(api.db, auth.claims, async (tx) => {
    if (studentId !== null) {
      const student = await tx
        .selectFrom('students')
        .select('id')
        .where('id', '=', studentId)
        .executeTakeFirst();
      if (!student) throw new AppError('NOT_FOUND');
    }
    await insertConsents(tx, [
      {
        familyId: auth.familyId,
        studentId,
        type: body.type,
        version: body.version,
        granted: body.granted,
        grantedBy: auth.profileId,
        ...evidence,
      },
    ]);
    const row = (await currentConsents(tx)).find(
      (r) => r.consent_type === body.type && r.student_id === studentId,
    );
    if (!row) throw new AppError('INTERNAL');
    api.logger.info(
      { familyId: auth.familyId, studentId, consentType: body.type, granted: body.granted },
      'consent recorded',
    );
    return toState(row);
  });
}

/**
 * Consent gate for endpoints that touch a student's data [BE-X-05]: throws `CONSENT_REQUIRED`
 * with the first missing consent. Runs with the service role because students cannot read
 * `consents` under RLS.
 */
export async function requireStudentConsents(
  api: ApiDeps,
  familyId: string,
  studentId: string,
  types: readonly ConsentType[] = ['minor_profile', 'ai_processing'],
): Promise<void> {
  const rows = await consentsForStudent(api.db, familyId, studentId);
  for (const type of types) {
    if (!hasConsent(rows, type, isStudentConsent(type) ? studentId : null)) {
      throw new AppError('CONSENT_REQUIRED', undefined, `${type} consent required`, {
        consent: type,
        studentId: isStudentConsent(type) ? studentId : null,
      });
    }
  }
}
