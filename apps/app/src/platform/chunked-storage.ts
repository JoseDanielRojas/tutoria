// Key-value storage for secrets (sessions, device secrets). Screens never touch it directly:
// they go through `secure-store` (apps/CLAUDE.md §8).

export interface SecureKV {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/**
 * Some secure stores cap the size of one value (expo-secure-store warns above 2048 bytes), and a
 * Supabase session is larger. This splits a value into numbered chunks under `<key>.<n>` and keeps
 * the chunk count under `<key>`.
 */
export function createChunkedStorage(backend: SecureKV, chunkSize = 1800): SecureKV {
  async function removeChunks(key: string): Promise<void> {
    const count = Number(await backend.getItem(key));
    if (!Number.isInteger(count) || count <= 0) return;
    for (let i = 0; i < count; i += 1) await backend.removeItem(`${key}.${i}`);
  }

  return {
    async getItem(key) {
      const raw = await backend.getItem(key);
      if (raw === null) return null;
      const count = Number(raw);
      if (!Number.isInteger(count) || count < 0) return null;
      const parts: string[] = [];
      for (let i = 0; i < count; i += 1) {
        const part = await backend.getItem(`${key}.${i}`);
        if (part === null) return null; // Partial write: treat as missing, never as a session.
        parts.push(part);
      }
      return parts.join('');
    },
    async setItem(key, value) {
      await removeChunks(key);
      const count = Math.max(1, Math.ceil(value.length / chunkSize));
      for (let i = 0; i < count; i += 1) {
        await backend.setItem(`${key}.${i}`, value.slice(i * chunkSize, (i + 1) * chunkSize));
      }
      await backend.setItem(key, String(count));
    },
    async removeItem(key) {
      await removeChunks(key);
      await backend.removeItem(key);
    },
  };
}
