import { MAX_MATERIAL_PAGES } from '@tutoria/contracts';

import { addPhotos, isPdfTray, movePage, photosLeft, removePage } from './page-tray';
import type { PreparedPage } from './prepare-image';

const photo = (n: number): PreparedPage => ({
  uri: `file:///cache/p${n}.jpg`,
  contentType: 'image/jpeg',
  sizeBytes: 1000,
});
const pdf: PreparedPage = {
  uri: 'file:///cache/doc.pdf',
  contentType: 'application/pdf',
  sizeBytes: 5000,
};
const uris = (tray: readonly PreparedPage[]) => tray.map((page) => page.uri);

describe('M03-R03 page tray', () => {
  it('M03-R03 adds photos up to 10 and counts the ones that did not fit', () => {
    const nine = Array.from({ length: 9 }, (_, i) => photo(i));
    const { tray, dropped } = addPhotos(nine, [photo(9), photo(10), photo(11)]);
    expect(tray).toHaveLength(MAX_MATERIAL_PAGES);
    expect(tray.at(-1)).toEqual(photo(9));
    expect(dropped).toBe(2);
    expect(photosLeft(tray)).toBe(0);
  });

  it('M03-R03 never mixes a PDF with photos: photos replace the PDF', () => {
    expect(isPdfTray([pdf])).toBe(true);
    expect(photosLeft([pdf])).toBe(MAX_MATERIAL_PAGES);
    expect(uris(addPhotos([pdf], [photo(1)]).tray)).toEqual(['file:///cache/p1.jpg']);
  });

  it('M03-R03 moves and removes pages', () => {
    const tray = [photo(1), photo(2), photo(3)];
    expect(uris(movePage(tray, 2, -1))).toEqual(uris([photo(1), photo(3), photo(2)]));
    expect(uris(movePage(tray, 0, 1))).toEqual(uris([photo(2), photo(1), photo(3)]));
    expect(movePage(tray, 0, -1)).toBe(tray);
    expect(movePage(tray, 2, 1)).toBe(tray);
    expect(uris(removePage(tray, 1))).toEqual(uris([photo(1), photo(3)]));
  });
});
