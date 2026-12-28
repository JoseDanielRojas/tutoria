import type { CloseFamilyRequest, CloseFamilyResponse, DataRequest } from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import type { ApiDeps } from '../../deps.ts';
import type { GuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { QUEUES } from '../../lib/jobs.ts';
import {
  exportExpiresAt,
  purgeAfter,
  readRetention,
  type RetentionSettings,
} from '../../lib/retention.ts';
import { BUCKETS, familyObject } from '../../lib/storage.ts';
import type { Tx } from '../students/repo.ts';
import { createDataRequest, type DataRequestRow } from './privileged/requests.ts';

/** Maps a row to the contract; signs the export link while it is still valid (BE-PRV-01). */
async function toDataRequest(
  api: ApiDeps,
  familyId: string,
  row: DataRequestRow,
  retention: RetentionSettings,
): Promise<DataRequest> {
  let download: DataRequest['download'] = null;
  if (row.kind === 'export' && row.status === 'done' && row.result_path && row.completed_at) {
    const expiresAt = exportExpiresAt(row.completed_at, retention);
    const seconds = Math.floor((expiresAt.getTime() - api.now().getTime()) / 1000);
    const object = familyObject(row.result_path, BUCKETS.exports, familyId);
    if (seconds > 0 && object) {
      download = {
        // Data exports: link valid until completion + 24 h (§4 Privacy), not the photo limit.
        url: await api.storage.createSignedReadUrl(object, seconds),
        expiresAt: expiresAt.toISOString(),
      };
    }
  }
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    studentId: row.student_id,
    createdAt: row.created_at.toISOString(),
    completedAt: row.completed_at?.toISOString() ?? null,
    download,
  };
}

const REQUEST_COLUMNS = [
  'id',
  'kind',
  'status',
  'student_id',
  'result_path',
  'created_at',
  'completed_at',
] as const;

/** Checks the student is visible under RLS; returns the retention settings (global table). */
async function visibleStudentRetention(tx: Tx, studentId: string): Promise<RetentionSettings> {
  const student = await tx
    .selectFrom('students')
    .select('id')
    .where('id', '=', studentId)
    .executeTakeFirst();
  if (!student) throw new AppError('NOT_FOUND');
  return readRetention(tx);
}

/**
 * `POST /v1/students/:id/export` [BE-PRV-01]: records an `export` data request (audit logged)
 * and enqueues `export.student`, which builds the ZIP (JSON + photos).
 */
export async function requestStudentExport(
  api: ApiDeps,
  auth: GuardianAuth,
  studentId: string,
  ipAddress: string | null,
): Promise<DataRequest> {
  const retention = await withUserContext(api.db, auth.claims, (tx) =>
    visibleStudentRetention(tx, studentId),
  );
  const { request } = await createDataRequest(api.db, {
    familyId: auth.familyId,
    studentId,
    kind: 'export',
    requestedBy: auth.profileId,
    ipAddress,
  });
  await api.jobs.send(
    QUEUES.exportStudent,
    { dataRequestId: request.id, familyId: auth.familyId },
    { singletonKey: request.id },
  );
  api.logger.info(
    { familyId: auth.familyId, studentId, dataRequestId: request.id },
    'student export requested',
  );
  return toDataRequest(api, auth.familyId, request, retention);
}

/**
 * `DELETE /v1/students/:id` [BE-PRV-02, DB-35]: records a `delete_student` data request (audit
 * logged) and enqueues `delete.student` (rows, storage objects, embeddings, exports).
 */
export async function requestStudentDeletion(
  api: ApiDeps,
  auth: GuardianAuth,
  studentId: string,
  ipAddress: string | null,
): Promise<DataRequest> {
  const retention = await withUserContext(api.db, auth.claims, (tx) =>
    visibleStudentRetention(tx, studentId),
  );
  const { request } = await createDataRequest(api.db, {
    familyId: auth.familyId,
    studentId,
    kind: 'delete_student',
    requestedBy: auth.profileId,
    ipAddress,
  });
  await api.jobs.send(
    QUEUES.deleteStudent,
    { dataRequestId: request.id, familyId: auth.familyId },
    { singletonKey: request.id },
  );
  api.logger.info(
    { familyId: auth.familyId, studentId, dataRequestId: request.id },
    'student deletion requested',
  );
  return toDataRequest(api, auth.familyId, request, retention);
}

/**
 * `POST /v1/families/me/close` [BE-PRV-03, DB-30]: only the family owner, with the family name
 * typed as confirmation. Sets `families.closed_at` (kept if already closed) and records a
 * `delete_family` data request; `retention.purge` hard-deletes the family after the retention
 * period.
 */
export async function closeFamily(
  api: ApiDeps,
  auth: GuardianAuth,
  body: CloseFamilyRequest,
  ipAddress: string | null,
): Promise<CloseFamilyResponse> {
  const now = api.now();
  const { closedAt, retention } = await withUserContext(api.db, auth.claims, async (tx) => {
    const profile = await tx
      .selectFrom('profiles')
      .select('is_family_owner')
      .where('id', '=', auth.profileId)
      .executeTakeFirst();
    if (!profile?.is_family_owner) throw new AppError('FORBIDDEN', undefined, 'Owner only');
    const family = await tx
      .selectFrom('families')
      .select(['name', 'closed_at'])
      .where('id', '=', auth.familyId)
      .executeTakeFirstOrThrow();
    const normalize = (s: string) => s.trim().normalize('NFC').toLocaleLowerCase('es');
    if (normalize(family.name) !== normalize(body.confirmFamilyName)) {
      throw new AppError('VALIDATION', undefined, 'Confirmation does not match', [
        { path: ['confirmFamilyName'], code: 'mismatch' },
      ]);
    }
    const settings = await readRetention(tx);
    if (family.closed_at !== null) return { closedAt: family.closed_at, retention: settings };
    await tx
      .updateTable('families')
      .set({ closed_at: now })
      .where('id', '=', auth.familyId)
      .execute();
    return { closedAt: now, retention: settings };
  });
  const { request } = await createDataRequest(api.db, {
    familyId: auth.familyId,
    studentId: null,
    kind: 'delete_family',
    requestedBy: auth.profileId,
    ipAddress,
  });
  api.logger.info({ familyId: auth.familyId, dataRequestId: request.id }, 'family closed');
  return {
    closedAt: closedAt.toISOString(),
    purgeAfter: purgeAfter(closedAt, retention).toISOString(),
    dataRequest: await toDataRequest(api, auth.familyId, request, retention),
  };
}

/** `GET /v1/data-requests` [BE-PRV-04]: the family's requests, newest first (RLS). */
export async function listDataRequests(api: ApiDeps, auth: GuardianAuth): Promise<DataRequest[]> {
  const { rows, retention } = await withUserContext(api.db, auth.claims, async (tx) => ({
    rows: await tx
      .selectFrom('data_requests')
      .select(REQUEST_COLUMNS)
      .orderBy('created_at', 'desc')
      .orderBy('id')
      .limit(100)
      .execute(),
    retention: await readRetention(tx),
  }));
  return Promise.all(rows.map((r) => toDataRequest(api, auth.familyId, r, retention)));
}

/** `GET /v1/data-requests/:id` [BE-PRV-04]. Another family's request is `NOT_FOUND` (RLS). */
export async function getDataRequest(
  api: ApiDeps,
  auth: GuardianAuth,
  id: string,
): Promise<DataRequest> {
  const { row, retention } = await withUserContext(api.db, auth.claims, async (tx) => ({
    row: await tx
      .selectFrom('data_requests')
      .select(REQUEST_COLUMNS)
      .where('id', '=', id)
      .executeTakeFirst(),
    retention: await readRetention(tx),
  }));
  if (!row) throw new AppError('NOT_FOUND');
  return toDataRequest(api, auth.familyId, row, retention);
}
