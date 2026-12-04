import { describe, expect, it } from 'vitest';
import {
  createSupabaseStorage,
  InMemoryObjectStorage,
  READ_URL_TTL_SECONDS,
  splitPath,
  StorageError,
} from './storage.ts';

interface Call {
  url: string;
  method: string;
  body: string | undefined;
  headers: Record<string, string>;
}

function fakeFetch(responses: Array<() => Response>) {
  const calls: Call[] = [];
  const fetch = (url: string, init: RequestInit): Promise<Response> => {
    calls.push({
      url,
      method: init.method ?? 'GET',
      body: typeof init.body === 'string' ? init.body : undefined,
      headers: init.headers as Record<string, string>,
    });
    const next = responses.shift();
    return Promise.resolve(next ? next() : new Response(null, { status: 500 }));
  };
  return { calls, fetch };
}

const json =
  (body: unknown, status = 200) =>
  () =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('BE-ING-01 Supabase storage adapter', () => {
  const now = () => new Date('2026-12-01T10:00:00Z');

  it('BE-ING-01 signs uploads and reads of private objects with the service key', async () => {
    const { calls, fetch } = fakeFetch([
      json({ url: '/object/upload/sign/materials/f/uploads/u.jpg?token=t' }),
      json({ signedURL: '/object/sign/materials/f/m/1.jpg?token=r' }),
    ]);
    const storage = createSupabaseStorage({
      url: 'https://proj.supabase.co/',
      serviceRoleKey: 'service-key',
      now,
      fetch,
    });
    const up = await storage.createSignedUploadUrl('materials/f/uploads/u.jpg');
    expect(up.url).toBe(
      'https://proj.supabase.co/storage/v1/object/upload/sign/materials/f/uploads/u.jpg?token=t',
    );
    expect(up.expiresAt.toISOString()).toBe('2026-12-01T12:00:00.000Z');
    const read = await storage.createSignedReadUrl('materials/f/m/1.jpg', READ_URL_TTL_SECONDS);
    expect(read).toBe(
      'https://proj.supabase.co/storage/v1/object/sign/materials/f/m/1.jpg?token=r',
    );
    expect(calls[0]).toMatchObject({
      method: 'POST',
      url: 'https://proj.supabase.co/storage/v1/object/upload/sign/materials/f/uploads/u.jpg',
    });
    expect(calls[0]?.headers['authorization']).toBe('Bearer service-key');
    expect(JSON.parse(calls[1]?.body ?? '{}')).toEqual({ expiresIn: 300 });
    expect(READ_URL_TTL_SECONDS).toBeLessThanOrEqual(600);
  });

  it('stat returns size and type, or null when missing', async () => {
    const { fetch } = fakeFetch([
      () =>
        new Response(null, {
          status: 200,
          headers: { 'content-length': '1234', 'content-type': 'image/jpeg' },
        }),
      () => new Response(null, { status: 404 }),
    ]);
    const storage = createSupabaseStorage({ url: 'https://p', serviceRoleKey: 'k', fetch });
    expect(await storage.stat('materials/a/b.jpg')).toEqual({
      sizeBytes: 1234,
      contentType: 'image/jpeg',
    });
    expect(await storage.stat('materials/a/c.jpg')).toBeNull();
  });

  it('move is idempotent when the object already moved', async () => {
    const { calls, fetch } = fakeFetch([
      json({ error: 'not found' }, 400),
      () => new Response(null, { status: 404 }), // stat(from)
      () => new Response(null, { status: 200, headers: { 'content-length': '1' } }), // stat(to)
    ]);
    const storage = createSupabaseStorage({ url: 'https://p', serviceRoleKey: 'k', fetch });
    await storage.move('materials/f/uploads/u.jpg', 'materials/f/m/1.jpg');
    expect(JSON.parse(calls[0]?.body ?? '{}')).toEqual({
      bucketId: 'materials',
      sourceKey: 'f/uploads/u.jpg',
      destinationKey: 'f/m/1.jpg',
    });
    await expect(storage.move('materials/a.jpg', 'imports/a.jpg')).rejects.toBeInstanceOf(
      StorageError,
    );
  });

  it('errors carry the operation and status only', async () => {
    const { fetch } = fakeFetch([json({ message: 'secret detail' }, 500)]);
    const storage = createSupabaseStorage({ url: 'https://p', serviceRoleKey: 'k', fetch });
    const err = await storage.download('materials/x/y.jpg').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StorageError);
    expect(String(err)).not.toContain('secret');
  });

  it('paths are bucket-qualified', () => {
    expect(splitPath('materials/f/m/1.jpg')).toEqual({ bucket: 'materials', key: 'f/m/1.jpg' });
    expect(() => splitPath('nobucket')).toThrow(StorageError);
  });
});

describe('InMemoryObjectStorage', () => {
  it('moves objects and refuses to sign missing ones', async () => {
    const s = new InMemoryObjectStorage();
    s.put('materials/a/u.jpg', 'x', 'image/jpeg');
    await s.move('materials/a/u.jpg', 'materials/a/m/1.jpg');
    await s.move('materials/a/u.jpg', 'materials/a/m/1.jpg'); // idempotent
    expect(await s.stat('materials/a/m/1.jpg')).toEqual({
      sizeBytes: 1,
      contentType: 'image/jpeg',
    });
    await expect(s.createSignedReadUrl('materials/a/u.jpg', 60)).rejects.toBeInstanceOf(
      StorageError,
    );
  });
});
