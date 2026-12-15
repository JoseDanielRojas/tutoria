import { DARK_LUMINANCE, meanLuminance } from '@/features/materials/dark-photo';

import type { IsDarkPhoto } from './photo-darkness.types';

export type { CapturedPhoto, IsDarkPhoto } from './photo-darkness.types';

const SAMPLE = 32;

/** Web: browsers give no EXIF, so a 32×32 copy of the frame is drawn and its mean luminance read. */
export const isDarkPhoto: IsDarkPhoto = async ({ uri }) => {
  try {
    const image = new Image();
    image.src = uri;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = SAMPLE;
    canvas.height = SAMPLE;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(image, 0, 0, SAMPLE, SAMPLE);
    return meanLuminance(context.getImageData(0, 0, SAMPLE, SAMPLE).data) < DARK_LUMINANCE;
  } catch {
    return null;
  }
};
