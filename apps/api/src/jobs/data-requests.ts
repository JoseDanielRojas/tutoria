// Status transitions of `data_requests` for the privacy jobs (service role, filtered by
// family_id). `error` stores a machine code only, never content.
import type { DB } from '@tutoria/db';
import type { Transaction } from 'kysely';

export interface ClaimedRequest {
  id: string;
  studentId: string | null;
  requestedBy: string;
  status: 'pending' | 'running' | 'done' | 'failed';
}

/**
 * Loads the request and marks it `running`. Returns null when it no longer exists (e.g. the
 * family was purged) or is already `done` (job retried after success: nothing to do).
 */
export async function claimRequest(
  tx: Transaction<DB>,
  familyId: string,
  id: string,
  kind: 'export' | 'delete_student',
): Promise<ClaimedRequest | null> {
  const row = await tx
    .selectFrom('data_requests')
    .select(['id', 'student_id', 'requested_by', 'status'])
    .where('id', '=', id)
    .where('family_id', '=', familyId)
    .where('kind', '=', kind)
    .forUpdate()
    .executeTakeFirst();
  if (!row || row.status === 'done') return null;
  await tx
    .updateTable('data_requests')
    .set({ status: 'running', error: null })
    .where('id', '=', id)
    .where('family_id', '=', familyId)
    .execute();
  return {
    id: row.id,
    studentId: row.student_id,
    requestedBy: row.requested_by,
    status: row.status,
  };
}

export async function completeRequest(
  tx: Transaction<DB>,
  familyId: string,
  id: string,
  now: Date,
  resultPath: string | null = null,
): Promise<void> {
  await tx
    .updateTable('data_requests')
    .set({ status: 'done', completed_at: now, result_path: resultPath, error: null })
    .where('id', '=', id)
    .where('family_id', '=', familyId)
    .execute();
}

export async function failRequest(
  tx: Transaction<DB>,
  familyId: string,
  id: string,
  now: Date,
  code: string,
): Promise<void> {
  await tx
    .updateTable('data_requests')
    .set({ status: 'failed', completed_at: now, error: code })
    .where('id', '=', id)
    .where('family_id', '=', familyId)
    .execute();
}
