import {
  REQUIRED_ACCOUNT_CONSENTS,
  REQUIRED_STUDENT_CONSENTS,
  STUDENT_CONSENT_TYPES,
  type ConsentGrant,
  type ConsentType,
  type PendingConsent,
} from '@tutoria/contracts';
import { AppError } from '../../lib/errors.ts';
import { currentVersion } from './legal.ts';

/** Latest consent decision (a row of the `current_consents` view). */
export interface CurrentConsentRow {
  consent_type: ConsentType;
  student_id: string | null;
  document_version: string;
  granted: boolean;
  created_at: Date;
}

export function isStudentConsent(type: ConsentType): boolean {
  return (STUDENT_CONSENT_TYPES as readonly ConsentType[]).includes(type);
}

/** Why a required consent blocks, or null when it is granted for the current version. */
function pendingReason(row: CurrentConsentRow | undefined): PendingConsent['reason'] | null {
  if (!row) return 'missing';
  if (!row.granted) return 'revoked';
  if (row.document_version !== currentVersion(row.consent_type)) return 'outdated';
  return null;
}

/**
 * Required consents that are missing, revoked or outdated [BE-X-05, BE-AUTH-07]: the account
 * consents (when `includeAccount`) and the student consents of each student id.
 */
export function pendingConsents(
  rows: readonly CurrentConsentRow[],
  studentIds: readonly string[],
  includeAccount = true,
): PendingConsent[] {
  const find = (type: ConsentType, studentId: string | null) =>
    rows.find((r) => r.consent_type === type && r.student_id === studentId);
  const out: PendingConsent[] = [];
  const check = (type: ConsentType, studentId: string | null) => {
    const reason = pendingReason(find(type, studentId));
    if (reason) out.push({ type, studentId, currentVersion: currentVersion(type), reason });
  };
  if (includeAccount) for (const type of REQUIRED_ACCOUNT_CONSENTS) check(type, null);
  for (const studentId of studentIds) {
    for (const type of REQUIRED_STUDENT_CONSENTS) check(type, studentId);
  }
  return out;
}

/** Whether a consent is granted for the current version (BE-X-05). */
export function hasConsent(
  rows: readonly CurrentConsentRow[],
  type: ConsentType,
  studentId: string | null,
): boolean {
  const row = rows.find((r) => r.consent_type === type && r.student_id === studentId);
  return pendingReason(row) === null;
}

/**
 * Validates consent decisions sent with onboarding / create student: allowed types only, no
 * duplicates, current document version. Throws `VALIDATION`.
 */
export function validateGrants(
  grants: readonly ConsentGrant[],
  allowed: readonly ConsentType[],
): void {
  const seen = new Set<ConsentType>();
  for (const g of grants) {
    if (!allowed.includes(g.type) || seen.has(g.type)) {
      throw new AppError('VALIDATION', undefined, 'Unexpected consent', [
        { path: ['consents'], code: 'invalid_consent' },
      ]);
    }
    if (g.version !== currentVersion(g.type)) {
      throw new AppError('VALIDATION', undefined, 'Outdated consent version', [
        { path: ['consents'], code: 'outdated_version' },
      ]);
    }
    seen.add(g.type);
  }
}
