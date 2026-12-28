// Job `export.student` [BE-PRV-01, DB-33]: builds a ZIP with every row of the student's data as
// JSON (`datos.json`) plus the original photos (`fotos/`), stores it at
// `exports/{family_id}/{data_request_id}.zip` and marks the data request done. The guardian
// downloads it with a signed URL valid 24 h (GET /v1/data-requests/:id). Idempotent: a done
// request is skipped, a retried one overwrites the same object.
import type { DB } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import { sql, type RawBuilder, type Transaction } from 'kysely';
import { writeAudit } from '../lib/audit.ts';
import { ADMIN_ONLY_CATEGORY_LIST } from '../lib/safety-policy.ts';
import { safeErrorFields } from '../lib/logger.ts';
import { BUCKETS, downloadIfExists, familyObject } from '../lib/storage.ts';
import { buildZip, type ZipEntry } from '../lib/zip.ts';
import { claimRequest, completeRequest, failRequest } from './data-requests.ts';
import type { DataRequestJob, JobDeps } from './deps.ts';

export const EXPORT_FORMAT = 'tutoria-student-export/1';

/** Never exported: secrets, server-only replay data, derived vectors. */
const EXCLUDED_COLUMNS = ['pin_hash', 'llm_content', 'embedding', 'fts', 'refresh_token_hash'];

type Scope = (fam: string, sid: string) => RawBuilder<unknown>;

const ownedBy =
  (col: string): Scope =>
  (_fam, sid) =>
    sql`t.${sql.ref(col)} = ${sid}`;
const childOf =
  (fk: string, parent: string): Scope =>
  (fam, sid) =>
    sql`t.${sql.ref(fk)} in (select p.id from ${sql.table(parent)} p where p.family_id = ${fam} and p.student_id = ${sid})`;

/** Every table holding the student's data, and how its rows are found. */
export const EXPORT_TABLES: readonly (readonly [string, Scope])[] = [
  ['students', ownedBy('id')],
  ['consents', ownedBy('student_id')],
  ['student_subjects', ownedBy('student_id')],
  ['topics', ownedBy('student_id')],
  ['learning_objectives', childOf('topic_id', 'topics')],
  ['school_event_students', ownedBy('student_id')],
  [
    'school_events',
    (fam, sid) =>
      sql`t.id in (select s.event_id from school_event_students s where s.family_id = ${fam} and s.student_id = ${sid})`,
  ],
  ['school_event_topics', childOf('topic_id', 'topics')],
  ['materials', ownedBy('student_id')],
  ['material_pages', childOf('material_id', 'materials')],
  ['tutoring_sessions', ownedBy('student_id')],
  ['session_pillars', childOf('session_id', 'tutoring_sessions')],
  ['session_messages', childOf('session_id', 'tutoring_sessions')],
  ['questions', ownedBy('student_id')],
  ['assessments', ownedBy('student_id')],
  ['assessment_items', childOf('assessment_id', 'assessments')],
  ['answers', ownedBy('student_id')],
  ['mastery', ownedBy('student_id')],
  ['mastery_events', ownedBy('student_id')],
  ['misconceptions', ownedBy('student_id')],
  ['achievements', ownedBy('student_id')],
  ['study_availability', ownedBy('student_id')],
  ['study_plans', ownedBy('student_id')],
  ['study_tasks', ownedBy('student_id')],
  ['notification_preferences', ownedBy('recipient_student_id')],
  ['notifications', ownedBy('recipient_student_id')],
  // BE-SAF-02 interim: admin-only alerts (`abuse`) and their excerpts never reach the guardian.
  [
    'safety_alerts',
    (_fam, sid) =>
      sql`t.student_id = ${sid} and t.category not in (${sql.join([...ADMIN_ONLY_CATEGORY_LIST])})`,
  ],
];

async function collectRows(
  tx: Transaction<DB>,
  familyId: string,
  studentId: string,
): Promise<Record<string, unknown[]>> {
  const out: Record<string, unknown[]> = {};
  for (const [table, scope] of EXPORT_TABLES) {
    const res = await sql<{ rows: unknown[] }>`
      select coalesce(jsonb_agg(to_jsonb(t) - ${EXCLUDED_COLUMNS}::text[]), '[]'::jsonb) as rows
      from ${sql.table(table)} t
      where t.family_id = ${familyId} and ${scope(familyId, studentId)}`.execute(tx);
    out[table] = res.rows[0]?.rows ?? [];
  }
  return out;
}

function extension(path: string): string {
  const match = /\.([a-z0-9]{1,5})$/i.exec(path);
  return match?.[1]?.toLowerCase() ?? 'bin';
}

interface PhotoRef {
  stored: string;
  name: string;
}

async function photoRefs(
  tx: Transaction<DB>,
  familyId: string,
  studentId: string,
): Promise<PhotoRef[]> {
  const pages = await tx
    .selectFrom('material_pages as p')
    .innerJoin('materials as m', (j) =>
      j.onRef('m.id', '=', 'p.material_id').onRef('m.family_id', '=', 'p.family_id'),
    )
    .select(['p.material_id', 'p.page_number', 'p.storage_path'])
    .where('p.family_id', '=', familyId)
    .where('m.student_id', '=', studentId)
    .execute();
  const answers = await tx
    .selectFrom('answers')
    .select(['id', 'photo_path'])
    .where('family_id', '=', familyId)
    .where('student_id', '=', studentId)
    .where('photo_path', 'is not', null)
    .execute();
  return [
    ...pages.map((p) => ({
      stored: p.storage_path,
      name: `fotos/materiales/${p.material_id}/${String(p.page_number)}.${extension(p.storage_path)}`,
    })),
    ...answers.map((a) => ({
      stored: a.photo_path ?? '',
      name: `fotos/respuestas/${a.id}.${extension(a.photo_path ?? '')}`,
    })),
  ];
}

export function exportObjectPath(familyId: string, dataRequestId: string): string {
  return `${familyId}/${dataRequestId}.zip`;
}

export async function handleExportStudent(deps: JobDeps, job: DataRequestJob): Promise<void> {
  const { familyId, dataRequestId } = job;
  const scope = { actor: 'worker', familyId, reason: 'export.student' } as const;

  const claimed = await withServiceRole(deps.db, scope, (tx) =>
    claimRequest(tx, familyId, dataRequestId, 'export'),
  );
  if (!claimed) return;
  const studentId = claimed.studentId;
  const now = deps.now();
  try {
    const collected = studentId
      ? await withServiceRole(deps.db, scope, async (tx) => ({
          tables: await collectRows(tx, familyId, studentId),
          photos: await photoRefs(tx, familyId, studentId),
        }))
      : null;
    if (!studentId || !collected || collected.tables['students']?.length !== 1) {
      await withServiceRole(deps.db, scope, (tx) =>
        failRequest(tx, familyId, dataRequestId, deps.now(), 'student_not_found'),
      );
      deps.logger.warn({ familyId, dataRequestId }, 'export.student: student not found');
      return;
    }

    const entries: ZipEntry[] = [];
    let missingPhotos = 0;
    for (const photo of collected.photos) {
      const object = familyObject(photo.stored, BUCKETS.materials, familyId);
      const bytes = object ? await downloadIfExists(deps.storage, object) : null;
      if (bytes === null) missingPhotos += 1;
      else entries.push({ name: photo.name, data: bytes });
    }
    const document = {
      format: EXPORT_FORMAT,
      exportedAt: now.toISOString(),
      familyId,
      studentId,
      tables: collected.tables,
    };
    entries.unshift({
      name: 'datos.json',
      data: new TextEncoder().encode(JSON.stringify(document, null, 2)),
    });
    const path = exportObjectPath(familyId, dataRequestId);
    await deps.storage.upload(
      `${BUCKETS.exports}/${path}`,
      buildZip(entries, now),
      'application/zip',
    );

    await withServiceRole(deps.db, scope, async (tx) => {
      await completeRequest(tx, familyId, dataRequestId, deps.now(), `${BUCKETS.exports}/${path}`);
      await writeAudit(tx, [
        {
          actorId: claimed.requestedBy,
          actorRole: 'guardian',
          familyId,
          action: 'export.student',
          entityType: 'student',
          entityId: studentId,
          metadata: {
            dataRequestId,
            photos: entries.length - 1,
            missingPhotos,
          },
        },
      ]);
    });
    deps.logger.info(
      { familyId, studentId, dataRequestId, photos: entries.length - 1, missingPhotos },
      'export.student done',
    );
  } catch (err) {
    deps.logger.error(
      { familyId, dataRequestId, ...safeErrorFields(err) },
      'export.student failed',
    );
    await withServiceRole(deps.db, scope, (tx) =>
      failRequest(tx, familyId, dataRequestId, deps.now(), 'export_failed'),
    );
    throw err; // pg-boss retries; a retry sets the request back to running.
  }
}
