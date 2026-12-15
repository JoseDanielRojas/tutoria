/** One signed upload of a local file (M03-R07, FE-X-09). */
export interface PutFileRequest {
  /** Local file: `file://` on native, `blob:`/`data:` on web. Never logged. */
  uri: string;
  /** The ticket's signed `uploadUrl`. Never logged. */
  url: string;
  /** The ticket's `headers`, sent as they are. */
  headers: Record<string, string>;
  /** Bytes sent so far and the total, as the upload goes. */
  onProgress?: (sent: number, total: number) => void;
}

/** What the storage answered, or no answer at all (no network, dropped connection). */
export type PutFileResult = { kind: 'response'; status: number } | { kind: 'offline' };

/** Sends a local file with `PUT` straight to Storage, not through the API client. */
export type PutFile = (request: PutFileRequest) => Promise<PutFileResult>;

/** Deletes a local file the app created; missing files are ignored. */
export type DeleteFile = (uri: string) => Promise<void>;
