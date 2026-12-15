import { UPLOAD_MAX_BYTES, type MaterialContentType } from '@tutoria/contracts';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { logger, type Logger } from '@/lib/logger';

/** Long edge of an uploaded photo (FE-CAM-02, BE-ING-01). */
export const MAX_LONG_EDGE = 2048;
/** JPEG quality of an uploaded photo. */
export const JPEG_QUALITY = 0.8;

/** A page the user picked or took, before preparation. Dimensions come from the picker. */
export type PickedPage =
  | { kind: 'image'; uri: string; width: number; height: number }
  | { kind: 'pdf'; uri: string; sizeBytes: number | null };

/** A page ready to upload: a local file, its content type and its size in bytes. */
export interface PreparedPage {
  uri: string;
  contentType: MaterialContentType;
  sizeBytes: number;
}

/** Why a page cannot be uploaded; the screens turn it into a sentence. */
export type PrepareFailure = 'tooLarge' | 'failed';

export type PrepareResult =
  { ok: true; page: PreparedPage } | { ok: false; reason: PrepareFailure };

/** A resize that keeps the ratio and brings the long edge to `MAX_LONG_EDGE`, or none. */
export function resizeFor(
  width: number,
  height: number,
): { width: number } | { height: number } | null {
  if (Math.max(width, height) <= MAX_LONG_EDGE) return null;
  return width >= height ? { width: MAX_LONG_EDGE } : { height: MAX_LONG_EDGE };
}

/** Whether a file of `sizeBytes` fits the contract's limit for its type (M03-R06). */
export const fitsUploadLimit = (contentType: MaterialContentType, sizeBytes: number): boolean =>
  sizeBytes > 0 && sizeBytes <= UPLOAD_MAX_BYTES[contentType];

/** Re-encodes an image to JPEG, resized when given; returns the new local file. */
export type EncodeJpeg = (
  uri: string,
  resize: { width: number } | { height: number } | null,
) => Promise<{ uri: string }>;

/** The size in bytes of a local file (or `blob:`/`data:` URL on web). */
export type SizeOf = (uri: string) => Promise<number>;

/**
 * Decodes no larger than needed, applies the resize, and saves a JPEG. Saving through the
 * manipulator writes a new file without the source's EXIF (location, device), on native and on
 * web, where the library draws on a canvas.
 */
export const encodeJpeg: EncodeJpeg = async (uri, resize) => {
  const context = ImageManipulator.manipulate(uri);
  try {
    if (resize) context.resize(resize);
    const image = await context.renderAsync();
    try {
      const saved = await image.saveAsync({ compress: JPEG_QUALITY, format: SaveFormat.JPEG });
      return { uri: saved.uri };
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
};

/** Reads the size through `fetch`, which handles `file:` on native and `blob:` on web. */
export const sizeOfUri: SizeOf = async (uri) => (await (await fetch(uri)).blob()).size;

export interface PrepareDeps {
  encode?: EncodeJpeg;
  sizeOf?: SizeOf;
  log?: Logger;
}

/**
 * Prepares one page for upload (M03-R06): photos are always re-encoded as JPEG at
 * `JPEG_QUALITY` (so HEIC and PNG become JPEG and no EXIF survives), resized to
 * `MAX_LONG_EDGE` when larger; a PDF is kept as it is. Then the size is checked against
 * `UPLOAD_MAX_BYTES` before any request. Logs the outcome kind only, never the URI (M03-R20).
 */
export async function preparePage(
  page: PickedPage,
  { encode = encodeJpeg, sizeOf = sizeOfUri, log = logger }: PrepareDeps = {},
): Promise<PrepareResult> {
  try {
    if (page.kind === 'pdf') {
      const sizeBytes = page.sizeBytes ?? (await sizeOf(page.uri));
      if (!fitsUploadLimit('application/pdf', sizeBytes)) {
        log.event('materials.pdf_too_large');
        return { ok: false, reason: 'tooLarge' };
      }
      return { ok: true, page: { uri: page.uri, contentType: 'application/pdf', sizeBytes } };
    }

    const { uri } = await encode(page.uri, resizeFor(page.width, page.height));
    const sizeBytes = await sizeOf(uri);
    if (!fitsUploadLimit('image/jpeg', sizeBytes)) {
      log.event('materials.photo_too_large');
      return { ok: false, reason: 'tooLarge' };
    }
    return { ok: true, page: { uri, contentType: 'image/jpeg', sizeBytes } };
  } catch {
    log.event(`materials.${page.kind === 'pdf' ? 'pdf' : 'photo'}_prepare_failed`);
    return { ok: false, reason: 'failed' };
  }
}
