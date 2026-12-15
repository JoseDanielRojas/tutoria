import type { DeleteFile, PutFile } from './upload.types';

export type { DeleteFile, PutFile, PutFileRequest, PutFileResult } from './upload.types';

/**
 * Web upload with progress: `XMLHttpRequest`, because `fetch` reports no upload progress. The
 * file is read from its `blob:`/`data:` URL first.
 */
export const putFile: PutFile = async ({ uri, url, headers, onProgress }) => {
  let body: Blob;
  try {
    body = await (await fetch(uri)).blob();
  } catch {
    return { kind: 'offline' };
  }
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    if (onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress(event.loaded, event.total);
      };
    }
    xhr.onload = () => resolve({ kind: 'response', status: xhr.status });
    xhr.onerror = () => resolve({ kind: 'offline' });
    xhr.ontimeout = () => resolve({ kind: 'offline' });
    xhr.send(body);
  });
};

/** Frees an object URL the app created; other URLs need nothing. */
export const deleteFile: DeleteFile = async (uri) => {
  if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
};
