// Calendar import files through the uploads table [BE-ING-01, BE-CAL-04]. A guardian uploads an
// `.ics` / `.csv` with `POST /v1/uploads` (purpose `calendar_import`) and sends its `uploadId` to
// `POST /v1/calendar-imports`; this reads the stored text. Service role (actor `integrations`),
// always filtered by family_id (DB-04): the caller was already authorized as a guardian of it.
import { CalendarImportContentType } from '@tutoria/contracts';
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import type { ObjectStorage } from '../../../lib/storage.ts';
import { UploadTooLargeError, type UploadReader } from '../../../lib/uploads.ts';

export function uploadsReader(db: Db, storage: ObjectStorage): UploadReader {
  return {
    async readText({ familyId, uploadId, maxBytes }) {
      const row = await withServiceRole(
        db,
        { actor: 'integrations', familyId, reason: 'uploads.calendar_import' },
        (tx) =>
          tx
            .selectFrom('uploads')
            .select(['storage_path', 'content_type'])
            .where('id', '=', uploadId)
            .where('family_id', '=', familyId)
            .where('purpose', '=', 'calendar_import')
            .executeTakeFirst(),
      );
      if (!row || !CalendarImportContentType.safeParse(row.content_type).success) return null;
      const info = await storage.stat(row.storage_path);
      if (!info) return null;
      if (info.sizeBytes > maxBytes) throw new UploadTooLargeError();
      const bytes = await storage.download(row.storage_path);
      if (bytes.byteLength > maxBytes) throw new UploadTooLargeError();
      return new TextDecoder('utf-8').decode(bytes);
    },
  };
}
