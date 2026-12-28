import {
  MaterialContentType,
  UPLOAD_MAX_BYTES,
  type ConfirmMaterialRequest,
  type ConfirmMaterialResponse,
  type CreateMaterialRequest,
  type Material,
  type MaterialListQuery,
  type MaterialPage,
  type MaterialSummary,
} from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import type { ApiDeps } from '../../deps.ts';
import { AppError } from '../../lib/errors.ts';
import { QUEUES } from '../../lib/jobs.ts';
import { safeErrorFields } from '../../lib/logger.ts';
import { READ_URL_TTL_SECONDS } from '../../lib/storage.ts';
import { requireAiBudget } from '../ai/budget.ts';
import { findTopicDetail } from '../curriculum/repo.ts';
import type { Tx } from '../students/repo.ts';
import {
  AI_CONSENTS,
  assertSelf,
  assertStudentVisible,
  READ_CONSENTS,
  requireConsents,
  type MemberAuth,
} from './access.ts';
import { confirmMaterialTx } from './confirm.ts';
import { pagePath } from './paths.ts';
import { confirmAsStudent } from './privileged/student-confirm.ts';
import { selectMaterials, selectPages, toDetection, toSummary, type PageRow } from './repo.ts';

function invalid(code: string, path: string[] = ['uploadIds']): AppError {
  return new AppError('VALIDATION', undefined, 'Invalid uploads', [{ path, code }]);
}

/** Base media type, e.g. `image/jpeg; charset=x` → `image/jpeg`. */
function baseType(value: string | null): string | null {
  return value === null ? null : (value.split(';')[0]?.trim().toLowerCase() ?? null);
}

/** Sends a job; on failure the material stays in its state and `material.sweep` re-sends. */
async function enqueue(
  api: ApiDeps,
  queue: typeof QUEUES.materialExtract | typeof QUEUES.materialEmbed,
  familyId: string,
  materialId: string,
): Promise<void> {
  try {
    await api.jobs.send(queue, { materialId, familyId }, { singletonKey: materialId });
  } catch (err) {
    api.logger.warn({ familyId, materialId, queue, ...safeErrorFields(err) }, 'enqueue failed');
  }
}

/**
 * `POST /v1/materials` [BE-ING-01, BE-ING-02]: turns uploads into the pages of a new material
 * (status `uploaded`), moves the objects to `materials/{family_id}/{material_id}/{page}.{ext}`
 * and enqueues `material.extract`.
 */
export async function createMaterial(
  api: ApiDeps,
  auth: MemberAuth,
  body: CreateMaterialRequest,
): Promise<Material> {
  assertSelf(auth, body.studentId);
  await withUserContext(api.db, auth.claims, (tx) => assertStudentVisible(tx, body.studentId));
  await requireConsents(api, auth, body.studentId, AI_CONSENTS);
  await requireAiBudget(api, auth.familyId);
  const now = api.now();

  const { materialId, moves } = await withUserContext(api.db, auth.claims, async (tx) => {
    if (body.subjectHint !== undefined) {
      const subject = await tx
        .selectFrom('subjects')
        .select('id')
        .where('id', '=', body.subjectHint)
        .executeTakeFirst();
      if (!subject) throw invalid('unknown_subject', ['subjectHint']);
    }
    const rows = await tx
      .selectFrom('uploads')
      .select([
        'id',
        'purpose',
        'status',
        'student_id',
        'content_type',
        'storage_path',
        'expires_at',
      ])
      .where('id', 'in', body.uploadIds)
      .forUpdate()
      .execute();
    const byId = new Map(rows.map((r) => [r.id, r]));
    const uploads = body.uploadIds.map((id) => {
      const row = byId.get(id);
      if (!row || row.purpose !== 'material' || row.student_id !== body.studentId) {
        throw invalid('unknown_upload');
      }
      if (row.status !== 'pending') {
        throw new AppError('CONFLICT', undefined, 'Upload already used', {
          reason: 'upload_already_used',
        });
      }
      if (row.expires_at.getTime() <= now.getTime()) throw invalid('upload_expired');
      const contentType = MaterialContentType.safeParse(row.content_type).data;
      if (contentType === undefined) throw invalid('unknown_upload');
      return { ...row, contentType };
    });

    // A material is either photos (one page each) or exactly one PDF.
    const pdfs = uploads.filter((u) => u.contentType === 'application/pdf').length;
    if (pdfs > 0 && uploads.length > 1) throw invalid('mixed_upload_types');
    const kind = pdfs === 1 ? 'pdf' : 'photo';

    // The client uploaded straight to Storage: check what is really there.
    for (const u of uploads) {
      const info = await api.storage.stat(u.storage_path);
      if (!info) throw invalid('upload_missing');
      if (info.sizeBytes > UPLOAD_MAX_BYTES[u.contentType]) throw invalid('upload_too_large');
      const stored = baseType(info.contentType);
      if (stored !== null && stored !== 'application/octet-stream' && stored !== u.contentType) {
        throw invalid('upload_type_mismatch');
      }
    }

    const material = await tx
      .insertInto('materials')
      .values({
        family_id: auth.familyId,
        student_id: body.studentId,
        subject_id: body.subjectHint ?? null,
        kind,
        status: 'uploaded',
        uploaded_by_role: auth.kind,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const pages = uploads.map((u, i) => ({
      upload: u,
      pageNumber: i + 1,
      path: pagePath(auth.familyId, material.id, i + 1, u.contentType),
    }));
    await tx
      .insertInto('material_pages')
      .values(
        pages.map((p) => ({
          family_id: auth.familyId,
          material_id: material.id,
          page_number: p.pageNumber,
          storage_path: p.path,
        })),
      )
      .execute();
    for (const p of pages) {
      await tx
        .updateTable('uploads')
        .set({
          status: 'attached',
          attached_at: now,
          material_id: material.id,
          page_number: p.pageNumber,
        })
        .where('id', '=', p.upload.id)
        .execute();
    }
    return {
      materialId: material.id,
      moves: pages.map((p) => ({ from: p.upload.storage_path, to: p.path })),
    };
  });

  // After commit. A failed move is retried by material.extract, which reads the upload path.
  await Promise.all(
    moves.map((m) =>
      api.storage.move(m.from, m.to).catch((err: unknown) => {
        api.logger.warn({ materialId, ...safeErrorFields(err) }, 'page move deferred');
      }),
    ),
  );
  api.logger.info(
    { familyId: auth.familyId, studentId: body.studentId, materialId, pages: moves.length },
    'material created',
  );
  await enqueue(api, QUEUES.materialExtract, auth.familyId, materialId);
  return getMaterial(api, auth, materialId);
}

/** Signed read URL for a page (≤ 10 min); falls back to the upload path before the move. */
async function signPage(api: ApiDeps, page: PageRow): Promise<MaterialPage | null> {
  const expiresAt = new Date(api.now().getTime() + READ_URL_TTL_SECONDS * 1000).toISOString();
  for (const path of [page.storage_path, page.upload_path]) {
    if (path === null) continue;
    try {
      const url = await api.storage.createSignedReadUrl(path, READ_URL_TTL_SECONDS);
      return {
        pageNumber: page.page_number,
        legibility: page.legibility,
        url,
        urlExpiresAt: expiresAt,
      };
    } catch {
      // try the next location
    }
  }
  return null;
}

async function loadMaterial(tx: Tx, id: string) {
  const row = await selectMaterials(tx).where('materials.id', '=', id).executeTakeFirst();
  if (!row) throw new AppError('NOT_FOUND');
  return { row, pages: await selectPages(tx, id) };
}

/** `GET /v1/materials/:id`: status, detection proposal and signed page URLs. */
export async function getMaterial(api: ApiDeps, auth: MemberAuth, id: string): Promise<Material> {
  const { row, pages } = await withUserContext(api.db, auth.claims, (tx) => loadMaterial(tx, id));
  await requireConsents(api, auth, row.student_id, READ_CONSENTS);
  const signed = await Promise.all(pages.map((p) => signPage(api, p)));
  const missing = signed.filter((p) => p === null).length;
  if (missing > 0) api.logger.warn({ materialId: id, missing }, 'page objects not found');
  return {
    ...toSummary(row),
    detection: toDetection(row.detection),
    pages: signed.filter((p): p is MaterialPage => p !== null),
  };
}

/** `GET /v1/students/:id/materials`: newest first. */
export async function listStudentMaterials(
  api: ApiDeps,
  auth: MemberAuth,
  studentId: string,
  query: MaterialListQuery,
): Promise<MaterialSummary[]> {
  assertSelf(auth, studentId);
  await withUserContext(api.db, auth.claims, (tx) => assertStudentVisible(tx, studentId));
  await requireConsents(api, auth, studentId, READ_CONSENTS);
  const rows = await withUserContext(api.db, auth.claims, (tx) => {
    let q = selectMaterials(tx)
      .where('materials.student_id', '=', studentId)
      .orderBy('materials.created_at', 'desc')
      .orderBy('materials.id', 'desc')
      .limit(query.limit);
    if (query.before !== undefined)
      q = q.where('materials.created_at', '<', new Date(query.before));
    return q.execute();
  });
  return rows.map(toSummary);
}

/**
 * `POST /v1/materials/:id/confirm` [BE-ING-05]: the user's (corrected) classification creates or
 * updates the topic and its 3-6 objectives, the material becomes `ready` and `material.embed`
 * is enqueued.
 */
export async function confirmMaterial(
  api: ApiDeps,
  auth: MemberAuth,
  id: string,
  body: ConfirmMaterialRequest,
): Promise<ConfirmMaterialResponse> {
  const visible = await withUserContext(api.db, auth.claims, (tx) =>
    tx.selectFrom('materials').select('student_id').where('id', '=', id).executeTakeFirst(),
  );
  if (!visible) throw new AppError('NOT_FOUND');
  await requireConsents(api, auth, visible.student_id, AI_CONSENTS);
  const now = api.now();
  const { topicId } =
    auth.kind === 'student'
      ? await confirmAsStudent(
          api.db,
          { familyId: auth.familyId, studentId: auth.studentId, materialId: id, now },
          body,
        )
      : await withUserContext(api.db, auth.claims, (tx) =>
          confirmMaterialTx(tx, { familyId: auth.familyId, studentId: null, now }, id, body),
        );
  api.logger.info(
    { familyId: auth.familyId, studentId: visible.student_id, materialId: id, topicId },
    'material confirmed',
  );
  await enqueue(api, QUEUES.materialEmbed, auth.familyId, id);
  const material = await getMaterial(api, auth, id);
  const topic = await withUserContext(api.db, auth.claims, (tx) => findTopicDetail(tx, topicId));
  if (!topic) throw new AppError('INTERNAL');
  return { material, topic };
}
