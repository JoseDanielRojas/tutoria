// `data_requests` and `audit_log` are read-only for guardians (init migration): the API
// writes them here with the service role, always filtered by the guardian's family_id
// (DB-04, DB-33). The caller has already checked, under RLS, that the student is visible.
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import { writeAudit, type AuditEntry } from '../../../lib/audit.ts';

export type DataRequestKind = 'export' | 'delete_student' | 'delete_family';

export interface DataRequestRow {
  id: string;
  kind: DataRequestKind;
  status: 'pending' | 'running' | 'done' | 'failed';
  student_id: string | null;
  result_path: string | null;
  created_at: Date;
  completed_at: Date | null;
}

export interface CreateDataRequestInput {
  familyId: string;
  studentId: string | null;
  kind: DataRequestKind;
  requestedBy: string;
  ipAddress: string | null;
}

/**
 * Creates a data request and its `*.requested` audit row in one transaction. A pending or running
 * request of the same kind for the same student (or family) is reused: retries are idempotent.
 */
export async function createDataRequest(
  db: Db,
  input: CreateDataRequestInput,
): Promise<{ request: DataRequestRow; created: boolean }> {
  return withServiceRole(
    db,
    { actor: 'privacy', familyId: input.familyId, reason: `privacy.${input.kind}` },
    async (tx, scope) => {
      const familyId = scope.familyId ?? '';
      let existingQuery = tx
        .selectFrom('data_requests')
        .select(['id', 'kind', 'status', 'student_id', 'result_path', 'created_at', 'completed_at'])
        .where('family_id', '=', familyId)
        .where('kind', '=', input.kind)
        .where('status', 'in', ['pending', 'running']);
      existingQuery =
        input.studentId === null
          ? existingQuery.where('student_id', 'is', null)
          : existingQuery.where('student_id', '=', input.studentId);
      const existing = await existingQuery.orderBy('created_at', 'desc').executeTakeFirst();
      if (existing) return { request: existing, created: false };

      const request = await tx
        .insertInto('data_requests')
        .values({
          family_id: familyId,
          student_id: input.studentId,
          kind: input.kind,
          requested_by: input.requestedBy,
        })
        .returning([
          'id',
          'kind',
          'status',
          'student_id',
          'result_path',
          'created_at',
          'completed_at',
        ])
        .executeTakeFirstOrThrow();
      const action = {
        export: 'export.student.requested',
        delete_student: 'delete.student.requested',
        delete_family: 'delete.family.requested',
      }[input.kind];
      await writeAudit(tx, [
        {
          actorId: input.requestedBy,
          actorRole: 'guardian',
          familyId,
          action,
          entityType: 'data_request',
          entityId: request.id,
          metadata: { studentId: input.studentId },
          ipAddress: input.ipAddress,
        },
      ]);
      return { request, created: true };
    },
  );
}

/** Audit rows for reads done by a guardian request (e.g. safety alerts, BE-SAF-05). */
export async function auditGuardianRead(
  db: Db,
  familyId: string,
  entries: readonly Omit<AuditEntry, 'familyId' | 'actorRole'>[],
): Promise<void> {
  if (entries.length === 0) return;
  await withServiceRole(
    db,
    { actor: 'privacy', familyId, reason: 'privacy.audit_read' },
    (tx, scope) =>
      writeAudit(
        tx,
        entries.map((e) => ({ ...e, familyId: scope.familyId, actorRole: 'guardian' as const })),
      ),
  );
}
