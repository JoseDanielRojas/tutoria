// Job `delete.student` [BE-PRV-02, DB-35]: real deletion of a student.
//   1. Storage first (paths are found through the rows): every object under
//      `materials/{family_id}/{material_id}/`, page paths and answer photos, and the
//      student's export ZIPs.
//   2. Rows: `delete from students` cascades to every student-owned table, including
//      `material_chunks` (embeddings), lockouts and refresh tokens. `ai_usage.student_id`
//      (no FK, metering only) is cleared. `data_requests` rows survive (no FK) as the record.
//   3. The data request is marked done and `audit_log` gets `delete.student`.
// Idempotent: a retry after a partial run finds fewer objects/rows and finishes the job.
import { withServiceRole } from '@tutoria/db/service';
import { writeAudit } from '../lib/audit.ts';
import { safeErrorFields } from '../lib/logger.ts';
import { BUCKETS, familyObject, removePrefix } from '../lib/storage.ts';
import { claimRequest, completeRequest, failRequest } from './data-requests.ts';
import type { DataRequestJob, JobDeps } from './deps.ts';

export async function handleDeleteStudent(deps: JobDeps, job: DataRequestJob): Promise<void> {
  const { familyId, dataRequestId } = job;
  const scope = { actor: 'worker', familyId, reason: 'delete.student' } as const;

  const claimed = await withServiceRole(deps.db, scope, (tx) =>
    claimRequest(tx, familyId, dataRequestId, 'delete_student'),
  );
  if (!claimed) return;
  const studentId = claimed.studentId;
  if (studentId === null) {
    await withServiceRole(deps.db, scope, (tx) =>
      failRequest(tx, familyId, dataRequestId, deps.now(), 'student_missing'),
    );
    return;
  }

  try {
    const refs = await withServiceRole(deps.db, scope, async (tx) => ({
      materials: await tx
        .selectFrom('materials')
        .select('id')
        .where('family_id', '=', familyId)
        .where('student_id', '=', studentId)
        .execute(),
      pages: await tx
        .selectFrom('material_pages as p')
        .innerJoin('materials as m', (j) =>
          j.onRef('m.id', '=', 'p.material_id').onRef('m.family_id', '=', 'p.family_id'),
        )
        .select('p.storage_path')
        .where('p.family_id', '=', familyId)
        .where('m.student_id', '=', studentId)
        .execute(),
      answers: await tx
        .selectFrom('answers')
        .select('photo_path')
        .where('family_id', '=', familyId)
        .where('student_id', '=', studentId)
        .where('photo_path', 'is not', null)
        .execute(),
      // Pending or used uploads (photo answers, material pages not attached yet) [BE-ING-01].
      uploads: await tx
        .selectFrom('uploads')
        .select(['storage_path'])
        .where('family_id', '=', familyId)
        .where('student_id', '=', studentId)
        .execute(),
      exports: await tx
        .selectFrom('data_requests')
        .select(['id', 'result_path'])
        .where('family_id', '=', familyId)
        .where('student_id', '=', studentId)
        .where('kind', '=', 'export')
        .where('result_path', 'is not', null)
        .execute(),
    }));

    let objects = 0;
    for (const m of refs.materials) {
      objects += await removePrefix(deps.storage, BUCKETS.materials, `${familyId}/${m.id}/`);
    }
    const singles = new Set<string>();
    const stored = [
      ...refs.pages.map((p) => ({ path: p.storage_path, bucket: BUCKETS.materials })),
      ...refs.answers.map((a) => ({ path: a.photo_path ?? '', bucket: BUCKETS.answers })),
      ...refs.uploads.map((u) => ({ path: u.storage_path, bucket: BUCKETS.materials })),
      ...refs.exports.map((e) => ({ path: e.result_path ?? '', bucket: BUCKETS.exports })),
    ];
    for (const s of stored) {
      const object = familyObject(s.path, s.bucket, familyId);
      if (object) singles.add(object);
    }
    const paths = [...singles];
    for (let i = 0; i < paths.length; i += 100) {
      await deps.storage.remove(paths.slice(i, i + 100));
    }
    objects += paths.length;

    const deleted = await withServiceRole(deps.db, scope, async (tx) => {
      const res = await tx
        .deleteFrom('students')
        .where('id', '=', studentId)
        .where('family_id', '=', familyId)
        .executeTakeFirst();
      // DB-23: stored responses of the guardian's requests can name the student (e.g.
      // POST /v1/students) and carry no student_id. Drop the family's entries: at worst a retry
      // within 24 h runs again instead of replaying.
      await tx.deleteFrom('api_idempotency_keys').where('family_id', '=', familyId).execute();
      await tx
        .updateTable('ai_usage')
        .set({ student_id: null })
        .where('family_id', '=', familyId)
        .where('student_id', '=', studentId)
        .execute();
      await tx
        .updateTable('data_requests')
        .set({ result_path: null })
        .where('family_id', '=', familyId)
        .where('student_id', '=', studentId)
        .where('kind', '=', 'export')
        .execute();
      await completeRequest(tx, familyId, dataRequestId, deps.now());
      await writeAudit(tx, [
        {
          actorId: claimed.requestedBy,
          actorRole: 'guardian',
          familyId,
          action: 'delete.student',
          entityType: 'student',
          entityId: studentId,
          metadata: { dataRequestId, storageObjects: objects },
        },
      ]);
      return Number(res.numDeletedRows);
    });
    deps.logger.info(
      { familyId, studentId, dataRequestId, storageObjects: objects, rows: deleted },
      'delete.student done',
    );
  } catch (err) {
    deps.logger.error(
      { familyId, dataRequestId, ...safeErrorFields(err) },
      'delete.student failed',
    );
    await withServiceRole(deps.db, scope, (tx) =>
      failRequest(tx, familyId, dataRequestId, deps.now(), 'delete_failed'),
    );
    throw err;
  }
}
