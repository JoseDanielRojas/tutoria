import { ConsentType } from '@tutoria/contracts';
import type { Tx } from '../students/repo.ts';
import type { CurrentConsentRow } from './pending.ts';

/** Narrows `current_consents` view rows (all columns nullable in the generated types). */
export function toConsentRows(
  rows: readonly {
    consent_type: string | null;
    student_id: string | null;
    document_version: string | null;
    granted: boolean | null;
    created_at: Date | null;
  }[],
): CurrentConsentRow[] {
  const out: CurrentConsentRow[] = [];
  for (const r of rows) {
    const type = ConsentType.safeParse(r.consent_type);
    if (!type.success || r.document_version === null || r.granted === null || !r.created_at) {
      continue;
    }
    out.push({
      consent_type: type.data,
      student_id: r.student_id,
      document_version: r.document_version,
      granted: r.granted,
      created_at: r.created_at,
    });
  }
  return out;
}

/** Latest consent per (student, type) visible under the guardian claims (RLS). */
export async function currentConsents(tx: Tx): Promise<CurrentConsentRow[]> {
  const rows = await tx
    .selectFrom('current_consents')
    .select(['consent_type', 'student_id', 'document_version', 'granted', 'created_at'])
    .execute();
  return toConsentRows(rows);
}

export interface ConsentInsert {
  familyId: string;
  studentId: string | null;
  type: ConsentType;
  version: string;
  granted: boolean;
  grantedBy: string;
  ipAddress: string | null;
  userAgent: string | null;
}

/** Appends consent decisions (DB-10: the ledger is append-only). */
export async function insertConsents(tx: Tx, rows: readonly ConsentInsert[]): Promise<void> {
  if (rows.length === 0) return;
  await tx
    .insertInto('consents')
    .values(
      rows.map((r) => ({
        family_id: r.familyId,
        student_id: r.studentId,
        consent_type: r.type,
        document_version: r.version,
        granted: r.granted,
        granted_by: r.grantedBy,
        ip_address: r.ipAddress,
        user_agent: r.userAgent,
      })),
    )
    .execute();
}
