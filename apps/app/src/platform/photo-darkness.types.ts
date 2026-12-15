/** A photo just taken by the in-app camera. */
export interface CapturedPhoto {
  uri: string;
  width: number;
  height: number;
  /** Native only; never logged or uploaded (preparation drops it). */
  exif?: unknown;
}

/** Whether a captured photo is too dark to read; `null` when it cannot tell (M03-R05). */
export type IsDarkPhoto = (photo: CapturedPhoto) => Promise<boolean | null>;
