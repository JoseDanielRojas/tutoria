// Privacy: data export, student deletion, family closure (specs/backend.md §4 Privacy,
// BE-PRV-01..04, DB-30, DB-33, DB-35). Contract change: reviewed by both developers.
import { z } from 'zod';
import { Id, IsoDateTime } from '../m1/common.ts';

/** DB `data_request_kind`. */
export const DataRequestKind = z.enum(['export', 'delete_student', 'delete_family']);
export type DataRequestKind = z.infer<typeof DataRequestKind>;

/** DB `data_request_status`. */
export const DataRequestStatus = z.enum(['pending', 'running', 'done', 'failed']);
export type DataRequestStatus = z.infer<typeof DataRequestStatus>;

/** Signed download link of a finished export (valid 24 h after completion, BE-PRV-01). */
export const DataExportDownload = z.object({
  url: z.url(),
  expiresAt: IsoDateTime,
});
export type DataExportDownload = z.infer<typeof DataExportDownload>;

/**
 * A privacy request. `studentId` stays after the student is deleted (the row outlives it).
 * `download` is set only for a `done` export whose link has not expired.
 */
export const DataRequest = z.object({
  id: Id,
  kind: DataRequestKind,
  status: DataRequestStatus,
  studentId: Id.nullable(),
  createdAt: IsoDateTime,
  completedAt: IsoDateTime.nullable(),
  download: DataExportDownload.nullable(),
});
export type DataRequest = z.infer<typeof DataRequest>;

/** `GET /v1/data-requests` response (newest first). */
export const DataRequestList = z.object({ dataRequests: z.array(DataRequest) });
export type DataRequestList = z.infer<typeof DataRequestList>;

/**
 * `POST /v1/families/me/close` body. The app asks for a typed confirmation (FE-SET-01) and
 * sends the family name it showed; a mismatch is `VALIDATION`.
 */
export const CloseFamilyRequest = z
  .object({ confirmFamilyName: z.string().min(1).max(200) })
  .strict();
export type CloseFamilyRequest = z.infer<typeof CloseFamilyRequest>;

/** `POST /v1/families/me/close` response: data is purged at `purgeAfter` (DB-30). */
export const CloseFamilyResponse = z.object({
  closedAt: IsoDateTime,
  purgeAfter: IsoDateTime,
  dataRequest: DataRequest,
});
export type CloseFamilyResponse = z.infer<typeof CloseFamilyResponse>;
