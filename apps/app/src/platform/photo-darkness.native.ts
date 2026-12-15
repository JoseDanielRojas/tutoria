import { isDarkFromExif } from '@/features/materials/dark-photo';

import type { IsDarkPhoto } from './photo-darkness.types';

export type { CapturedPhoto, IsDarkPhoto } from './photo-darkness.types';

/** Native: the EXIF returned with the capture, read before preparation strips it. */
export const isDarkPhoto: IsDarkPhoto = async ({ exif }) => isDarkFromExif(exif);
