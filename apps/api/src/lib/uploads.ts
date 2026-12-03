// Reading an uploaded file's text (the narrow read port the calendar import needs, BE-CAL-04).
// The uploads module (`POST /v1/uploads`, BE-ING-01) owns the storage layout; its
// `uploadsReader` (modules/uploads/privileged/calendar-imports.ts) is the default
// implementation. Tests may use `InMemoryUploads`.

export interface UploadReader {
  /**
   * UTF-8 text of an upload of the family, or null when the upload does not exist (or belongs to
   * another family). Throws `UploadTooLargeError` past `maxBytes`.
   */
  readText(input: { familyId: string; uploadId: string; maxBytes: number }): Promise<string | null>;
}

export class UploadTooLargeError extends Error {
  constructor() {
    super('upload too large');
    this.name = 'UploadTooLargeError';
  }
}

/** In-memory uploads for tests: key `${familyId}/${uploadId}`. */
export class InMemoryUploads implements UploadReader {
  readonly files = new Map<string, string>();

  put(familyId: string, uploadId: string, text: string): void {
    this.files.set(`${familyId}/${uploadId}`, text);
  }

  readText(input: { familyId: string; uploadId: string; maxBytes: number }) {
    const text = this.files.get(`${input.familyId}/${input.uploadId}`) ?? null;
    if (text !== null && Buffer.byteLength(text, 'utf8') > input.maxBytes) {
      return Promise.reject(new UploadTooLargeError());
    }
    return Promise.resolve(text);
  }
}
