import * as native from './upload.native';
import * as web from './upload.web';

const mockTask = {
  uploadAsync: jest.fn(),
  release: jest.fn(),
};
const mockFiles: { uri: string; exists: boolean; delete: jest.Mock }[] = [];

jest.mock('expo-file-system', () => ({
  UploadType: { BINARY_CONTENT: 0, MULTIPART: 1 },
  File: jest.fn().mockImplementation((uri: string) => {
    const file = { uri, exists: !uri.includes('missing'), delete: jest.fn() };
    mockFiles.push(file);
    return file;
  }),
  UploadTask: jest.fn().mockImplementation(() => mockTask),
}));

const request = (onProgress?: (sent: number, total: number) => void) => ({
  uri: 'file:///cache/page-1.jpg',
  url: 'https://storage.tutoria.test/upload/1?token=signed',
  headers: { 'Content-Type': 'image/jpeg' },
  onProgress,
});

describe('M03-R07 native putFile', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFiles.length = 0;
  });

  it('PUTs the file as binary with the ticket headers and reports progress', async () => {
    const { UploadTask } = jest.requireMock<{ UploadTask: jest.Mock }>('expo-file-system');
    const progress = jest.fn();
    mockTask.uploadAsync.mockResolvedValueOnce({ status: 200, body: '', headers: {} });

    await expect(native.putFile(request(progress))).resolves.toEqual({
      kind: 'response',
      status: 200,
    });
    const [, url, options] = UploadTask.mock.calls[0] as [
      unknown,
      string,
      { onProgress: (d: { bytesSent: number; totalBytes: number }) => void },
    ];
    expect(url).toBe('https://storage.tutoria.test/upload/1?token=signed');
    expect(options).toMatchObject({
      httpMethod: 'PUT',
      uploadType: 0,
      headers: { 'Content-Type': 'image/jpeg' },
    });
    options.onProgress({ bytesSent: 10, totalBytes: 40 });
    expect(progress).toHaveBeenCalledWith(10, 40);
    expect(mockTask.release).toHaveBeenCalled();
  });

  it('treats a failed task as offline', async () => {
    mockTask.uploadAsync.mockRejectedValueOnce(
      new Error('The Internet connection appears to be offline.'),
    );
    await expect(native.putFile(request())).resolves.toEqual({ kind: 'offline' });
    expect(mockTask.release).toHaveBeenCalled();
  });

  it('deletes existing files and ignores missing ones', async () => {
    await native.deleteFile('file:///cache/page-1.jpg');
    await native.deleteFile('file:///cache/missing.jpg');
    expect(mockFiles[0]!.delete).toHaveBeenCalled();
    expect(mockFiles[1]!.delete).not.toHaveBeenCalled();
  });
});

describe('M03-R07 web putFile', () => {
  const realFetch = globalThis.fetch;
  const RealXhr = globalThis.XMLHttpRequest;

  class FakeXhr {
    static last: FakeXhr | null = null;
    method = '';
    url = '';
    headers: Record<string, string> = {};
    body: unknown = null;
    status = 0;
    upload: {
      onprogress:
        ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null;
    } = {
      onprogress: null,
    };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    ontimeout: (() => void) | null = null;
    constructor() {
      FakeXhr.last = this;
    }
    open(method: string, url: string) {
      this.method = method;
      this.url = url;
    }
    setRequestHeader(name: string, value: string) {
      this.headers[name] = value;
    }
    send(body: unknown) {
      this.body = body;
    }
  }

  beforeEach(() => {
    globalThis.fetch = jest.fn(async () => ({
      blob: async () => 'BLOB',
    })) as unknown as typeof fetch;
    globalThis.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest;
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    globalThis.XMLHttpRequest = RealXhr;
  });

  it('sends the blob with PUT and the ticket headers, with progress', async () => {
    const progress = jest.fn();
    const pending = web.putFile({ ...request(progress), uri: 'blob:http://localhost/1' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const xhr = FakeXhr.last!;
    expect([xhr.method, xhr.url, xhr.headers, xhr.body]).toEqual([
      'PUT',
      'https://storage.tutoria.test/upload/1?token=signed',
      { 'Content-Type': 'image/jpeg' },
      'BLOB',
    ]);
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 5, total: 20 });
    expect(progress).toHaveBeenCalledWith(5, 20);
    xhr.status = 200;
    xhr.onload?.();
    await expect(pending).resolves.toEqual({ kind: 'response', status: 200 });
  });

  it('treats a network error as offline', async () => {
    const pending = web.putFile(request());
    await new Promise((resolve) => setTimeout(resolve, 0));
    FakeXhr.last!.onerror?.();
    await expect(pending).resolves.toEqual({ kind: 'offline' });
  });
});
