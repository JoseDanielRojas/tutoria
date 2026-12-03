import type { SecureKV } from '@/platform/secure-store';

import {
  REAUTH_INTENT_KEY,
  REAUTH_INTENT_TTL_MS,
  createReauthIntentStore,
  needsNewPin,
  toReauthReason,
} from './reauth-intent';

function memoryKV(): SecureKV & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => {
      data.set(key, value);
    },
    removeItem: async (key) => {
      data.delete(key);
    },
  };
}

describe('M01-R13 re-auth mark for the guardian exit flow', () => {
  it('M01-R13 survives until the sign-in comes back, then is used once', async () => {
    const kv = memoryKV();
    const store = createReauthIntentStore(kv, () => 1_000);
    await store.mark('locked');
    expect(await store.peek()).toBe('locked');
    expect(await store.take()).toBe('locked');
    expect(await store.take()).toBeNull();
    expect(kv.data.has(REAUTH_INTENT_KEY)).toBe(false);
  });

  it('M01-R13 ignores and removes a mark older than its time to live', async () => {
    const kv = memoryKV();
    let now = 0;
    const store = createReauthIntentStore(kv, () => now);
    await store.mark('forgot');
    now = REAUTH_INTENT_TTL_MS + 1;
    expect(await store.take()).toBeNull();
    expect(kv.data.has(REAUTH_INTENT_KEY)).toBe(false);
  });

  it('M01-R13 ignores a mark it cannot read', async () => {
    const kv = memoryKV();
    const store = createReauthIntentStore(kv, () => 0);
    kv.data.set(REAUTH_INTENT_KEY, 'not json');
    expect(await store.take()).toBeNull();
    kv.data.set(REAUTH_INTENT_KEY, JSON.stringify({ reason: 'admin', at: 0 }));
    expect(await store.take()).toBeNull();
  });

  it('M01-R13 stores only the reason and the time, never a PIN or a token', async () => {
    const kv = memoryKV();
    await createReauthIntentStore(kv, () => 42).mark('session');
    expect(JSON.parse(kv.data.get(REAUTH_INTENT_KEY) ?? '')).toEqual({ reason: 'session', at: 42 });
  });

  it('M01-R13 an expired session goes home; the other reasons ask for a new PIN', () => {
    expect(needsNewPin('session')).toBe(false);
    expect(needsNewPin('forgot')).toBe(true);
    expect(needsNewPin('locked')).toBe(true);
    expect(needsNewPin('recentAuth')).toBe(true);
    expect(toReauthReason('locked')).toBe('locked');
    expect(toReauthReason(undefined)).toBeNull();
  });
});
