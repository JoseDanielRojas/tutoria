import type { PickedPage } from './prepare-image';

/**
 * Hands the photos taken in the camera screen back to the new-upload screen under it. The camera
 * is its own route (full-screen modal), so the pages travel through this module, not params.
 */
export interface CameraHandoff {
  /** The new-upload screen listens while it is mounted; returns the unsubscribe. */
  listen(receive: (pages: PickedPage[]) => void): () => void;
  /** `false` when nobody listens: the caller then deletes the photos. */
  deliver(pages: PickedPage[]): boolean;
}

export function createCameraHandoff(): CameraHandoff {
  let receiver: ((pages: PickedPage[]) => void) | null = null;
  return {
    listen(receive) {
      receiver = receive;
      return () => {
        if (receiver === receive) receiver = null;
      };
    },
    deliver(pages) {
      if (!receiver) return false;
      receiver(pages);
      return true;
    },
  };
}

export const cameraHandoff = createCameraHandoff();
