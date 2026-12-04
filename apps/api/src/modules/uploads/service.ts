import { randomUUID } from 'node:crypto';
import { UPLOAD_MAX_BYTES, type CreateUploadRequest, type UploadTicket } from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import type { ApiDeps } from '../../deps.ts';
import { AppError } from '../../lib/errors.ts';
import { requireAiBudget } from '../ai/budget.ts';
import {
  AI_CONSENTS,
  assertSelf,
  assertStudentVisible,
  requireConsents,
  type MemberAuth,
} from '../materials/access.ts';
import { uploadPath } from '../materials/paths.ts';

/** How long an upload may wait to be attached to a material. */
export const UPLOAD_ATTACH_WINDOW_MS = 24 * 3600_000;

/**
 * `POST /v1/uploads` [BE-ING-01]: records the upload and returns a signed upload URL for a
 * private bucket. Material pages and photo answers (BE-TUT-03, BE-GRD-03) belong to a student
 * and are sent to the AI, so they need the AI consents and budget; calendar imports do not. Size and type limits come from the contract (images ≤ 10 MB, PDF ≤ 20 MB)
 * and are checked again against the stored object when the upload is used.
 */
export async function createUpload(
  api: ApiDeps,
  auth: MemberAuth,
  body: CreateUploadRequest,
): Promise<UploadTicket> {
  let studentId: string | null = null;
  if (body.purpose === 'material' || body.purpose === 'answer_photo') {
    studentId = body.studentId ?? (auth.kind === 'student' ? auth.studentId : null);
    if (studentId === null) {
      throw new AppError('VALIDATION', undefined, 'studentId required', [
        { path: ['studentId'], code: 'required' },
      ]);
    }
    assertSelf(auth, studentId);
  } else if (auth.kind !== 'guardian') {
    throw new AppError('FORBIDDEN');
  }

  if (studentId !== null) {
    const sid = studentId;
    await withUserContext(api.db, auth.claims, (tx) => assertStudentVisible(tx, sid));
    await requireConsents(api, auth, sid, AI_CONSENTS);
    await requireAiBudget(api, auth.familyId);
  }

  const id = randomUUID();
  const path = uploadPath(body.purpose, auth.familyId, id, body.contentType);
  const now = api.now();
  const signed = await withUserContext(api.db, auth.claims, async (tx) => {
    await tx
      .insertInto('uploads')
      .values({
        id,
        family_id: auth.familyId,
        student_id: studentId,
        purpose: body.purpose,
        content_type: body.contentType,
        size_bytes: String(body.sizeBytes),
        storage_path: path,
        created_by_role: auth.kind,
        expires_at: new Date(now.getTime() + UPLOAD_ATTACH_WINDOW_MS),
      })
      .execute();
    // Signed inside the transaction: if signing fails, no upload row is left behind.
    return api.storage.createSignedUploadUrl(path);
  });
  api.logger.info(
    { familyId: auth.familyId, studentId, uploadId: id, purpose: body.purpose },
    'upload created',
  );
  return {
    uploadId: id,
    method: 'PUT',
    uploadUrl: signed.url,
    headers: { 'content-type': body.contentType },
    expiresAt: signed.expiresAt.toISOString(),
    maxBytes: UPLOAD_MAX_BYTES[body.contentType],
  };
}
