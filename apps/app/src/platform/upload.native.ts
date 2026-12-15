import { File, UploadTask, UploadType } from 'expo-file-system';

import type { DeleteFile, PutFile } from './upload.types';

export type { DeleteFile, PutFile, PutFileRequest, PutFileResult } from './upload.types';

/** Native upload with progress: an `expo-file-system` upload task, the file sent as the body. */
export const putFile: PutFile = async ({ uri, url, headers, onProgress }) => {
  const task = new UploadTask(new File(uri), url, {
    httpMethod: 'PUT',
    uploadType: UploadType.BINARY_CONTENT,
    headers,
    sessionType: 'foreground',
    onProgress: onProgress && ((data) => onProgress(data.bytesSent, data.totalBytes)),
  });
  try {
    const result = await task.uploadAsync();
    return { kind: 'response', status: result.status };
  } catch {
    return { kind: 'offline' };
  } finally {
    task.release();
  }
};

/** Deletes a file from the app's cache (prepared photos, M03-R20). */
export const deleteFile: DeleteFile = async (uri) => {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Already gone or outside the app's files: nothing to clean.
  }
};
