import { MAX_MATERIAL_PAGES } from '@tutoria/contracts';

import type { PreparedPage } from './prepare-image';

/** The pages of a new material: up to 10 photos **or** one PDF, never both (M03-R03). */
export type Tray = readonly PreparedPage[];

export const isPdfTray = (tray: Tray): boolean => tray[0]?.contentType === 'application/pdf';

/** How many more photos fit; a PDF tray takes none until the PDF is replaced. */
export const photosLeft = (tray: Tray): number =>
  isPdfTray(tray) ? MAX_MATERIAL_PAGES : MAX_MATERIAL_PAGES - tray.length;

/**
 * Adds photos after the current ones (a PDF is replaced), up to the limit. `dropped` counts the
 * photos that did not fit.
 */
export function addPhotos(tray: Tray, photos: readonly PreparedPage[]) {
  const kept = isPdfTray(tray) ? [] : tray;
  const room = MAX_MATERIAL_PAGES - kept.length;
  return {
    tray: [...kept, ...photos.slice(0, Math.max(room, 0))],
    dropped: Math.max(photos.length - room, 0),
  };
}

/** Moves the page at `index` one place earlier (-1) or later (+1); out of range does nothing. */
export function movePage(tray: Tray, index: number, by: -1 | 1): Tray {
  const to = index + by;
  if (index < 0 || index >= tray.length || to < 0 || to >= tray.length) return tray;
  const next = [...tray];
  [next[index], next[to]] = [next[to]!, next[index]!];
  return next;
}

export const removePage = (tray: Tray, index: number): Tray => tray.filter((_, at) => at !== index);
