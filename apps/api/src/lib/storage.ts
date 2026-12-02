// Object storage for private files (photos, PDFs, calendar imports) [BE-ING-01].
// Paths are bucket-qualified: "<bucket>/<key>", e.g. `materials/{family_id}/{material_id}/1.jpg`.
// Only the API and the worker talk to Storage, with the service key; clients get short-lived
// signed URLs (CLAUDE.md: photos live in private buckets, read URLs valid ≤ 10 minutes).
import { AppError } from './errors.ts';

/** Signed read URLs for page images: 5 minutes (CLAUDE.md caps them at 10). */
export const READ_URL_TTL_SECONDS = 300;

export interface StoredObjectInfo {
  sizeBytes: number;
  contentType: string | null;
}

export interface SignedUpload {
  url: string;
  expiresAt: Date;
}

/** Storage seam: Supabase in production, `InMemoryObjectStorage` in tests. */
export interface ObjectStorage {
  /** URL the client PUTs the file to. */
  createSignedUploadUrl(path: string): Promise<SignedUpload>;
  createSignedReadUrl(path: string, expiresInSeconds: number): Promise<string>;
  /** `null` when the object does not exist. */
  stat(path: string): Promise<StoredObjectInfo | null>;
  /** Moves within one bucket. Idempotent: done when `from` is gone and `to` exists. */
  move(from: string, to: string): Promise<void>;
  download(path: string): Promise<Uint8Array>;
  remove(paths: readonly string[]): Promise<void>;
}

export class StorageError extends Error {
  constructor(
    readonly operation: string,
    readonly status: number | undefined,
  ) {
    // Operation and status only: paths contain ids but keep messages generic anyway.
    super(`storage ${operation} failed${status === undefined ? '' : ` (${status})`}`);
    this.name = 'StorageError';
  }
}

export function splitPath(path: string): { bucket: string; key: string } {
  const i = path.indexOf('/');
  if (i <= 0 || i === path.length - 1) throw new StorageError('path', undefined);
  return { bucket: path.slice(0, i), key: path.slice(i + 1) };
}

const encodeKey = (key: string) => key.split('/').map(encodeURIComponent).join('/');

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

/**
 * Supabase Storage REST API with the service role key. Supabase fixes signed upload URLs at
 * 2 hours.
 */
export function createSupabaseStorage(opts: {
  url: string;
  serviceRoleKey: string;
  now?: () => Date;
  fetch?: FetchLike;
}): ObjectStorage {
  const base = `${opts.url.replace(/\/$/, '')}/storage/v1`;
  const doFetch: FetchLike = opts.fetch ?? ((input, init) => fetch(input, init));
  const now = opts.now ?? (() => new Date());
  const headers = (extra: Record<string, string> = {}) => ({
    authorization: `Bearer ${opts.serviceRoleKey}`,
    apikey: opts.serviceRoleKey,
    ...extra,
  });
  const call = async (operation: string, url: string, init: RequestInit): Promise<Response> => {
    let res: Response;
    try {
      res = await doFetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
    } catch {
      throw new StorageError(operation, undefined);
    }
    return res;
  };
  const json = async (operation: string, res: Response): Promise<Record<string, unknown>> => {
    if (!res.ok) throw new StorageError(operation, res.status);
    const body: unknown = await res.json();
    if (body === null || typeof body !== 'object') throw new StorageError(operation, res.status);
    return body as Record<string, unknown>;
  };

  const storage: ObjectStorage = {
    async createSignedUploadUrl(path) {
      const { bucket, key } = splitPath(path);
      const res = await call(
        'sign_upload',
        `${base}/object/upload/sign/${bucket}/${encodeKey(key)}`,
        {
          method: 'POST',
          headers: headers(),
        },
      );
      const body = await json('sign_upload', res);
      if (typeof body['url'] !== 'string') throw new StorageError('sign_upload', res.status);
      return { url: `${base}${body['url']}`, expiresAt: new Date(now().getTime() + 2 * 3600_000) };
    },
    async createSignedReadUrl(path, expiresInSeconds) {
      const { bucket, key } = splitPath(path);
      const res = await call('sign_read', `${base}/object/sign/${bucket}/${encodeKey(key)}`, {
        method: 'POST',
        headers: headers({ 'content-type': 'application/json' }),
        body: JSON.stringify({ expiresIn: expiresInSeconds }),
      });
      const body = await json('sign_read', res);
      const signed = body['signedURL'] ?? body['signedUrl'];
      if (typeof signed !== 'string') throw new StorageError('sign_read', res.status);
      return `${base}${signed}`;
    },
    async stat(path) {
      const { bucket, key } = splitPath(path);
      const res = await call('stat', `${base}/object/authenticated/${bucket}/${encodeKey(key)}`, {
        method: 'HEAD',
        headers: headers(),
      });
      if (res.status === 404 || res.status === 400) return null;
      if (!res.ok) throw new StorageError('stat', res.status);
      const size = Number(res.headers.get('content-length'));
      return {
        sizeBytes: Number.isFinite(size) ? size : 0,
        contentType: res.headers.get('content-type'),
      };
    },
    async move(from, to) {
      const src = splitPath(from);
      const dst = splitPath(to);
      if (src.bucket !== dst.bucket) throw new StorageError('move', undefined);
      const res = await call('move', `${base}/object/move`, {
        method: 'POST',
        headers: headers({ 'content-type': 'application/json' }),
        body: JSON.stringify({
          bucketId: src.bucket,
          sourceKey: src.key,
          destinationKey: dst.key,
        }),
      });
      if (res.ok) return;
      // Already moved by an earlier attempt?
      if ((await storage.stat(from)) === null && (await storage.stat(to)) !== null) return;
      throw new StorageError('move', res.status);
    },
    async download(path) {
      const { bucket, key } = splitPath(path);
      const res = await call(
        'download',
        `${base}/object/authenticated/${bucket}/${encodeKey(key)}`,
        {
          method: 'GET',
          headers: headers(),
        },
      );
      if (!res.ok) throw new StorageError('download', res.status);
      return new Uint8Array(await res.arrayBuffer());
    },
    async remove(paths) {
      const byBucket = new Map<string, string[]>();
      for (const p of paths) {
        const { bucket, key } = splitPath(p);
        byBucket.set(bucket, [...(byBucket.get(bucket) ?? []), key]);
      }
      for (const [bucket, prefixes] of byBucket) {
        const res = await call('remove', `${base}/object/${bucket}`, {
          method: 'DELETE',
          headers: headers({ 'content-type': 'application/json' }),
          body: JSON.stringify({ prefixes }),
        });
        if (!res.ok) throw new StorageError('remove', res.status);
      }
    },
  };
  return storage;
}

/** Placeholder when Supabase Storage is not configured (development without Storage). */
export const unconfiguredStorage: ObjectStorage = {
  createSignedUploadUrl: unavailable,
  createSignedReadUrl: unavailable,
  stat: unavailable,
  move: unavailable,
  download: unavailable,
  remove: unavailable,
};

function unavailable(): Promise<never> {
  return Promise.reject(new AppError('INTERNAL', undefined, 'Storage is not configured'));
}

/** In-memory storage for tests (and a local dev fallback). */
export class InMemoryObjectStorage implements ObjectStorage {
  readonly objects = new Map<string, { bytes: Uint8Array; contentType: string | null }>();
  readonly signedReads: { path: string; expiresInSeconds: number }[] = [];

  constructor(
    private readonly now: () => Date = () => new Date(),
    private readonly baseUrl = 'https://storage.test',
  ) {}

  put(path: string, bytes: Uint8Array | string, contentType: string | null = null): void {
    splitPath(path);
    const data = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
    this.objects.set(path, { bytes: data, contentType });
  }

  createSignedUploadUrl(path: string): Promise<SignedUpload> {
    splitPath(path);
    return Promise.resolve({
      url: `${this.baseUrl}/upload/${path}?token=test`,
      expiresAt: new Date(this.now().getTime() + 2 * 3600_000),
    });
  }

  createSignedReadUrl(path: string, expiresInSeconds: number): Promise<string> {
    if (!this.objects.has(path)) return Promise.reject(new StorageError('sign_read', 400));
    this.signedReads.push({ path, expiresInSeconds });
    return Promise.resolve(`${this.baseUrl}/read/${path}?expires=${expiresInSeconds}`);
  }

  stat(path: string): Promise<StoredObjectInfo | null> {
    const o = this.objects.get(path);
    return Promise.resolve(
      o ? { sizeBytes: o.bytes.byteLength, contentType: o.contentType } : null,
    );
  }

  move(from: string, to: string): Promise<void> {
    if (splitPath(from).bucket !== splitPath(to).bucket) {
      return Promise.reject(new StorageError('move', undefined));
    }
    const o = this.objects.get(from);
    if (!o) {
      return this.objects.has(to)
        ? Promise.resolve()
        : Promise.reject(new StorageError('move', 404));
    }
    this.objects.delete(from);
    this.objects.set(to, o);
    return Promise.resolve();
  }

  download(path: string): Promise<Uint8Array> {
    const o = this.objects.get(path);
    return o ? Promise.resolve(o.bytes) : Promise.reject(new StorageError('download', 404));
  }

  remove(paths: readonly string[]): Promise<void> {
    for (const p of paths) this.objects.delete(p);
    return Promise.resolve();
  }
}
