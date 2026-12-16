// Photo answers backed by the uploads table [BE-ING-01, BE-TUT-03, BE-GRD-03]. A student uploads
// a photo with `POST /v1/uploads` (purpose `answer_photo`) and sends its `uploadId`; this resolves
// it to a short-lived signed read URL for the LLM grader. Service role (actor `tutor` / `grader`),
// always filtered by family_id and student_id (DB-04): the resolver runs inside a request whose
// caller was already authorized, but it has no claims of its own.
import { AnswerPhotoContentType, UPLOAD_MAX_BYTES } from '@tutoria/contracts';
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import { READ_URL_TTL_SECONDS, type ObjectStorage } from '../../../lib/storage.ts';

export interface PhotoRef {
  familyId: string;
  studentId: string;
  uploadId: string;
}

/** A resolved photo: signed read URL (≤ 10 min) and the storage path for `answers.photo_path`. */
export interface ResolvedPhoto {
  url: string;
  path: string;
}

export interface AnswerPhotoResolver {
  /** Null when the upload is unknown, not this student's, not a photo answer or not uploaded. */
  resolve(ref: PhotoRef): Promise<ResolvedPhoto | null>;
}

export function uploadsPhotoResolver(
  db: Db,
  storage: ObjectStorage,
  actor: 'tutor' | 'grader',
): AnswerPhotoResolver {
  return {
    async resolve(ref) {
      const row = await withServiceRole(
        db,
        { actor, familyId: ref.familyId, reason: 'uploads.answer_photo' },
        (tx) =>
          tx
            .selectFrom('uploads')
            .select(['storage_path', 'content_type'])
            .where('id', '=', ref.uploadId)
            .where('family_id', '=', ref.familyId)
            .where('student_id', '=', ref.studentId)
            .where('purpose', '=', 'answer_photo')
            .executeTakeFirst(),
      );
      if (!row) return null;
      const contentType = AnswerPhotoContentType.safeParse(row.content_type).data;
      if (contentType === undefined) return null;
      // The client PUTs straight to Storage: check the object exists and respects the limit.
      const info = await storage.stat(row.storage_path);
      if (!info || info.sizeBytes > UPLOAD_MAX_BYTES[contentType]) return null;
      const url = await storage.createSignedReadUrl(row.storage_path, READ_URL_TTL_SECONDS);
      return { url, path: row.storage_path };
    },
  };
}
