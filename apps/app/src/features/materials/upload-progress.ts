import type { Material } from '@tutoria/contracts';

import { isProcessing, isTakingLong } from './materials-api';
import type { PauseReason, UploadState } from './upload-queue';

/** What the uploading and processing screen shows (M03-R07, M03-R08). */
export type ProgressView =
  | { kind: 'idle' }
  | { kind: 'uploading'; current: number; total: number; percent: number }
  | { kind: 'creating' }
  | { kind: 'paused'; reason: PauseReason; uploaded: number; total: number }
  | { kind: 'processing'; takingLong: boolean }
  | { kind: 'review' }
  | { kind: 'ready' }
  | { kind: 'failed' };

/**
 * The queue says how the upload goes; once the material exists, its latest status (polled every
 * 3 s, M03-R08) decides, falling back to the one `POST /v1/materials` returned.
 */
export function progressView(
  state: UploadState,
  latest: Material | undefined,
  now: number,
): ProgressView {
  switch (state.phase) {
    case 'idle':
      return { kind: 'idle' };
    case 'uploading':
      return {
        kind: 'uploading',
        current: state.current,
        total: state.total,
        percent: Math.round(Math.min(Math.max(state.progress, 0), 1) * 100),
      };
    case 'creating':
      return { kind: 'creating' };
    case 'paused':
      return { kind: 'paused', reason: state.reason, uploaded: state.uploaded, total: state.total };
    case 'done': {
      const material = latest?.id === state.material.id ? latest : state.material;
      if (isProcessing(material.status)) {
        return { kind: 'processing', takingLong: isTakingLong(material, now) };
      }
      if (material.status === 'needs_confirmation') return { kind: 'review' };
      return material.status === 'ready' ? { kind: 'ready' } : { kind: 'failed' };
    }
  }
}
