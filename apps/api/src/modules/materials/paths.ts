// Storage paths ("<bucket>/<key>") for uploads and material pages [BE-ING-01]. Ids only: no
// file names or other user-provided text ever reach a path.
import type { UploadContentType } from '@tutoria/contracts';

const EXTENSION: Readonly<Record<UploadContentType, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
  'text/calendar': 'ics',
  'text/csv': 'csv',
};

export function extensionFor(contentType: UploadContentType): string {
  return EXTENSION[contentType];
}

/** Where the client PUTs a file before it is attached to a material. */
export function uploadPath(
  purpose: 'material' | 'calendar_import',
  familyId: string,
  uploadId: string,
  contentType: UploadContentType,
): string {
  const ext = extensionFor(contentType);
  return purpose === 'material'
    ? `materials/${familyId}/uploads/${uploadId}.${ext}`
    : `imports/${familyId}/${uploadId}.${ext}`;
}

/** Final page object: `materials/{family_id}/{material_id}/{page}.{ext}` (BE-ING-01). */
export function pagePath(
  familyId: string,
  materialId: string,
  pageNumber: number,
  contentType: UploadContentType,
): string {
  return `materials/${familyId}/${materialId}/${pageNumber}.${extensionFor(contentType)}`;
}

/** Content type implied by a stored page path. */
export function contentTypeOfPath(path: string): UploadContentType | null {
  const ext = path.slice(path.lastIndexOf('.') + 1);
  const entry = Object.entries(EXTENSION).find(([, e]) => e === ext);
  return entry ? (entry[0] as UploadContentType) : null;
}
