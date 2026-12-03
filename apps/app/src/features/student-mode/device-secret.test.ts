import type { SecureKV } from '@/platform/secure-store';

import {
  DEVICE_ID_KEY,
  DEVICE_SECRET_KEY,
  createDevicePairingStore,
  hasDeviceSecret,
} from './device-secret';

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

describe('M01-R10 device pairing storage', () => {
  it('M01-R10 keeps the device id and secret in the secure store only', async () => {
    const kv = memoryKV();
    await createDevicePairingStore(kv).save({ deviceId: 'device-1', deviceSecret: 'x'.repeat(40) });
    expect(kv.data.get(DEVICE_ID_KEY)).toBe('device-1');
    expect(kv.data.get(DEVICE_SECRET_KEY)).toBe('x'.repeat(40));
    expect(await hasDeviceSecret(kv)).toBe(true);
  });

  it('M01-R11 loads the stored pairing back', async () => {
    const kv = memoryKV();
    const store = createDevicePairingStore(kv);
    expect(await store.load()).toBeNull();
    await store.save({ deviceId: 'device-1', deviceSecret: 'x'.repeat(40) });
    expect(await store.load()).toEqual({ deviceId: 'device-1', deviceSecret: 'x'.repeat(40) });
  });

  it('M01-R14 clearing the pairing takes the device out of student mode', async () => {
    const kv = memoryKV();
    const store = createDevicePairingStore(kv);
    await store.save({ deviceId: 'device-1', deviceSecret: 'x'.repeat(40) });
    await store.clear();
    expect(kv.data.size).toBe(0);
    expect(await hasDeviceSecret(kv)).toBe(false);
  });

  it('M01-R10 without a stored secret the device is not in student mode', async () => {
    expect(await hasDeviceSecret(memoryKV())).toBe(false);
  });
});
