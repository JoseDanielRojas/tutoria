/**
 * The dark-photo check (M03-R05, design *Dark-photo check*). Thresholds are first guesses, to be
 * tuned on devices; nothing leaves the device.
 */

/** iOS `BrightnessValue` (APEX Bv): about 0 in a dim room, below this is too dark to read. */
export const DARK_BRIGHTNESS_VALUE = -1;
/** Android exposure time (s) × ISO: a long, high-ISO exposure means a dark scene. */
export const DARK_EXPOSURE_ISO = 40;
/** Web: mean luminance of the frame, 0-255. */
export const DARK_LUMINANCE = 60;

const numberOf = (value: unknown): number | null => {
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === 'number' && Number.isFinite(first) ? first : null;
};

/**
 * Whether the EXIF of a captured photo says it is dark: `null` when the photo carries no usable
 * exposure data (then no warning is shown).
 */
export function isDarkFromExif(exif: unknown): boolean | null {
  if (typeof exif !== 'object' || exif === null) return null;
  const data = exif as Record<string, unknown>;
  const brightness = numberOf(data.BrightnessValue);
  if (brightness !== null) return brightness < DARK_BRIGHTNESS_VALUE;
  const exposure = numberOf(data.ExposureTime);
  const iso = numberOf(data.ISOSpeedRatings ?? data.PhotographicSensitivity);
  if (exposure !== null && iso !== null) return exposure * iso > DARK_EXPOSURE_ISO;
  return null;
}

/** Mean luminance (Rec. 601) of RGBA pixels, 0-255. */
export function meanLuminance(rgba: ArrayLike<number>): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i + 2 < rgba.length; i += 4) {
    sum += 0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!;
    count += 1;
  }
  return count === 0 ? 255 : sum / count;
}
