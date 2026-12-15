import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

import type { PickedPage } from './prepare-image';

/** Where pages come from besides the in-app camera (M03-R04). File names are never kept. */
export interface PageSources {
  /** Photos from the gallery, several at once, at most `limit`; empty when cancelled. */
  pickPhotos(limit: number): Promise<PickedPage[]>;
  /** One PDF, or `null` when cancelled. */
  pickPdf(): Promise<PickedPage | null>;
}

export const devicePageSources: PageSources = {
  async pickPhotos(limit) {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: limit,
      orderedSelection: true,
      // Full quality here: the photo is resized and re-encoded once, in preparePage.
      quality: 1,
      exif: false,
    });
    if (result.canceled) return [];
    return result.assets.map(({ uri, width, height }) => ({ kind: 'image', uri, width, height }));
  },
  async pickPdf() {
    const result = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
      multiple: false,
    });
    const asset = result.canceled ? undefined : result.assets[0];
    if (!asset) return null;
    return { kind: 'pdf', uri: asset.uri, sizeBytes: asset.size ?? null };
  },
};
