// Uploads (specs/backend.md §4 Uploads, BE-ING-01). Contract change: reviewed by both developers.
import { z } from 'zod';
import { Id, IsoDateTime } from '../m1/common.ts';

const MB = 1024 * 1024;

/** Page files of a material. The app compresses photos to ≤ 2048 px long edge (BE-ING-01). */
export const MaterialContentType = z.enum([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);
export type MaterialContentType = z.infer<typeof MaterialContentType>;

/** Photos of handwritten work answering a tutor or assessment question (§6.1 `photo` input). */
export const AnswerPhotoContentType = z.enum(['image/jpeg', 'image/png', 'image/webp']);
export type AnswerPhotoContentType = z.infer<typeof AnswerPhotoContentType>;

/** Files for `POST /v1/calendar-imports` (BE-CAL-04). */
export const CalendarImportContentType = z.enum(['text/calendar', 'text/csv']);
export type CalendarImportContentType = z.infer<typeof CalendarImportContentType>;

export type UploadContentType = MaterialContentType | CalendarImportContentType;

/** Size limits per content type: images ≤ 10 MB, PDF ≤ 20 MB (§4), calendar files ≤ 2 MB. */
export const UPLOAD_MAX_BYTES: Readonly<Record<UploadContentType, number>> = {
  'image/jpeg': 10 * MB,
  'image/png': 10 * MB,
  'image/webp': 10 * MB,
  'application/pdf': 20 * MB,
  'text/calendar': 2 * MB,
  'text/csv': 2 * MB,
};

const SizeBytes = z.number().int().positive();

/**
 * `POST /v1/uploads` body. `studentId` names the student the material or photo answer belongs
 * to: required for a guardian, optional (and must be self) for a student. No file names are
 * sent (DB-31).
 */
export const CreateUploadRequest = z
  .discriminatedUnion('purpose', [
    z
      .object({
        purpose: z.literal('material'),
        studentId: Id.optional(),
        contentType: MaterialContentType,
        sizeBytes: SizeBytes,
      })
      .strict(),
    z
      .object({
        /** A photo of handwritten work, then sent as `{ kind: 'photo', uploadId }` (§6.1). */
        purpose: z.literal('answer_photo'),
        studentId: Id.optional(),
        contentType: AnswerPhotoContentType,
        sizeBytes: SizeBytes,
      })
      .strict(),
    z
      .object({
        purpose: z.literal('calendar_import'),
        contentType: CalendarImportContentType,
        sizeBytes: SizeBytes,
      })
      .strict(),
  ])
  .superRefine((v, ctx) => {
    if (v.sizeBytes > UPLOAD_MAX_BYTES[v.contentType]) {
      ctx.addIssue({
        code: 'too_big',
        origin: 'number',
        maximum: UPLOAD_MAX_BYTES[v.contentType],
        inclusive: true,
        path: ['sizeBytes'],
        message: 'File too large for its type',
      });
    }
  });
export type CreateUploadRequest = z.infer<typeof CreateUploadRequest>;

/**
 * `POST /v1/uploads` response: the app sends the file with `method` to `uploadUrl` (adding
 * `headers`), then references `uploadId` in `POST /v1/materials` or in a photo answer.
 */
export const UploadTicket = z.object({
  uploadId: Id,
  method: z.literal('PUT'),
  uploadUrl: z.url(),
  headers: z.record(z.string(), z.string()),
  /** The signed URL stops working after this time. */
  expiresAt: IsoDateTime,
  maxBytes: z.number().int().positive(),
});
export type UploadTicket = z.infer<typeof UploadTicket>;
