import { createLogger, type LogSink } from '@/lib/logger';

import {
  JPEG_QUALITY,
  MAX_LONG_EDGE,
  encodeJpeg,
  fitsUploadLimit,
  preparePage,
  resizeFor,
  type EncodeJpeg,
} from './prepare-image';

const MB = 1024 * 1024;

const mockContext = {
  resize: jest.fn(),
  renderAsync: jest.fn(),
  release: jest.fn(),
};
const mockImage = { saveAsync: jest.fn(), release: jest.fn() };

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
  ImageManipulator: { manipulate: jest.fn(() => mockContext) },
}));

function deps(sizes: Record<string, number>) {
  const logged: Parameters<LogSink>[0][] = [];
  const encode = jest.fn<ReturnType<EncodeJpeg>, Parameters<EncodeJpeg>>(async () => ({
    uri: 'file:///cache/prepared-1.jpg',
  }));
  const sizeOf = jest.fn(async (uri: string) => sizes[uri] ?? 0);
  return { encode, sizeOf, log: createLogger((event) => logged.push(event)), logged };
}

describe('M03-R06 resize and limits', () => {
  it('brings the long edge to 2048 px and leaves smaller photos alone', () => {
    expect(resizeFor(4000, 3000)).toEqual({ width: MAX_LONG_EDGE });
    expect(resizeFor(3000, 4000)).toEqual({ height: MAX_LONG_EDGE });
    expect(resizeFor(2048, 1536)).toBeNull();
    expect(resizeFor(1200, 1600)).toBeNull();
  });

  it('uses the contract limits: images 10 MB, PDF 20 MB', () => {
    expect(fitsUploadLimit('image/jpeg', 10 * MB)).toBe(true);
    expect(fitsUploadLimit('image/jpeg', 10 * MB + 1)).toBe(false);
    expect(fitsUploadLimit('application/pdf', 20 * MB)).toBe(true);
    expect(fitsUploadLimit('application/pdf', 25 * MB)).toBe(false);
    expect(fitsUploadLimit('image/jpeg', 0)).toBe(false);
  });
});

describe('M03-R06 M03-R20 preparePage', () => {
  it('M03-AC02 resizes a 4000×3000 photo and uploads the re-encoded JPEG, never the original', async () => {
    const d = deps({ 'file:///cache/prepared-1.jpg': 900_000 });
    const result = await preparePage(
      { kind: 'image', uri: 'file:///photos/IMG_0001.HEIC', width: 4000, height: 3000 },
      d,
    );
    expect(d.encode).toHaveBeenCalledWith('file:///photos/IMG_0001.HEIC', { width: 2048 });
    expect(result).toEqual({
      ok: true,
      page: { uri: 'file:///cache/prepared-1.jpg', contentType: 'image/jpeg', sizeBytes: 900_000 },
    });
  });

  it('re-encodes a small photo too, so its EXIF never reaches the upload', async () => {
    const d = deps({ 'file:///cache/prepared-1.jpg': 300_000 });
    const result = await preparePage(
      { kind: 'image', uri: 'file:///photos/small.jpg', width: 1600, height: 1200 },
      d,
    );
    expect(d.encode).toHaveBeenCalledWith('file:///photos/small.jpg', null);
    expect(result.ok && result.page.uri).toBe('file:///cache/prepared-1.jpg');
  });

  it('rejects a photo still over 10 MB after preparation', async () => {
    const d = deps({ 'file:///cache/prepared-1.jpg': 11 * MB });
    await expect(
      preparePage({ kind: 'image', uri: 'file:///photos/huge.png', width: 2000, height: 2000 }, d),
    ).resolves.toEqual({ ok: false, reason: 'tooLarge' });
    expect(d.logged).toEqual([{ name: 'materials.photo_too_large' }]);
  });

  it('M03-AC09 rejects a 25 MB PDF before anything else happens', async () => {
    const d = deps({});
    await expect(
      preparePage({ kind: 'pdf', uri: 'file:///docs/guia.pdf', sizeBytes: 25 * MB }, d),
    ).resolves.toEqual({ ok: false, reason: 'tooLarge' });
    expect(d.encode).not.toHaveBeenCalled();
    expect(d.sizeOf).not.toHaveBeenCalled();
    expect(d.logged).toEqual([{ name: 'materials.pdf_too_large' }]);
  });

  it('keeps a PDF as it is and reads its size when the picker gave none', async () => {
    const d = deps({ 'file:///docs/guia.pdf': 2 * MB });
    await expect(
      preparePage({ kind: 'pdf', uri: 'file:///docs/guia.pdf', sizeBytes: null }, d),
    ).resolves.toEqual({
      ok: true,
      page: { uri: 'file:///docs/guia.pdf', contentType: 'application/pdf', sizeBytes: 2 * MB },
    });
    expect(d.encode).not.toHaveBeenCalled();
  });

  it('reports a failed preparation without the file path', async () => {
    const d = deps({});
    d.encode.mockRejectedValueOnce(new Error('Could not decode file:///photos/IMG_0002.HEIC'));
    await expect(
      preparePage({ kind: 'image', uri: 'file:///photos/IMG_0002.HEIC', width: 10, height: 10 }, d),
    ).resolves.toEqual({ ok: false, reason: 'failed' });
    expect(d.logged).toEqual([{ name: 'materials.photo_prepare_failed' }]);
    expect(JSON.stringify(d.logged)).not.toContain('IMG_0002');
  });
});

describe('M03-R06 encodeJpeg', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockContext.renderAsync.mockResolvedValue(mockImage);
    mockImage.saveAsync.mockResolvedValue({
      uri: 'file:///cache/out.jpg',
      width: 2048,
      height: 1536,
    });
  });

  it('resizes, saves a JPEG at quality 0.8 and releases the native objects', async () => {
    await expect(encodeJpeg('file:///photos/a.heic', { width: 2048 })).resolves.toEqual({
      uri: 'file:///cache/out.jpg',
    });
    expect(mockContext.resize).toHaveBeenCalledWith({ width: 2048 });
    expect(mockImage.saveAsync).toHaveBeenCalledWith({ compress: JPEG_QUALITY, format: 'jpeg' });
    expect(mockImage.release).toHaveBeenCalled();
    expect(mockContext.release).toHaveBeenCalled();
  });

  it('skips the resize when none is needed and releases on failure', async () => {
    mockImage.saveAsync.mockRejectedValueOnce(new Error('disk full'));
    await expect(encodeJpeg('file:///photos/b.jpg', null)).rejects.toThrow('disk full');
    expect(mockContext.resize).not.toHaveBeenCalled();
    expect(mockImage.release).toHaveBeenCalled();
    expect(mockContext.release).toHaveBeenCalled();
  });
});
