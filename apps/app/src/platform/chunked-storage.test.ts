import { createChunkedStorage, type SecureKV } from './chunked-storage';

function memory(): SecureKV & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => {
      data.set(k, v);
    },
    removeItem: async (k) => {
      data.delete(k);
    },
  };
}

describe('M01-R01 chunked secure storage', () => {
  it('M01-R01 splits a large session into chunks and reads it back', async () => {
    const backend = memory();
    const store = createChunkedStorage(backend, 4);
    await store.setItem('sb', 'abcdefghij');
    expect(backend.data.get('sb')).toBe('3');
    expect([...backend.data.values()].every((v) => v.length <= 4)).toBe(true);
    expect(await store.getItem('sb')).toBe('abcdefghij');
  });

  it('M01-R01 a shorter value removes the old chunks', async () => {
    const backend = memory();
    const store = createChunkedStorage(backend, 4);
    await store.setItem('sb', 'abcdefghij');
    await store.setItem('sb', 'xy');
    expect(backend.data.has('sb.1')).toBe(false);
    expect(await store.getItem('sb')).toBe('xy');
  });

  it('M01-R01 a missing chunk reads as no session', async () => {
    const backend = memory();
    const store = createChunkedStorage(backend, 4);
    await store.setItem('sb', 'abcdefghij');
    backend.data.delete('sb.1');
    expect(await store.getItem('sb')).toBeNull();
  });

  it('M01-R01 removeItem clears every chunk', async () => {
    const backend = memory();
    const store = createChunkedStorage(backend, 4);
    await store.setItem('sb', 'abcdefghij');
    await store.removeItem('sb');
    expect(backend.data.size).toBe(0);
  });
});
