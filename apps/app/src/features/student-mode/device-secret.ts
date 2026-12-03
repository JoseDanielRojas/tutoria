import { secureStore, type SecureKV } from '@/platform/secure-store';

/** Where the paired device secret lives (M01-R10). Written by task 9, cleared on `DEVICE_REVOKED`. */
export const DEVICE_SECRET_KEY = 'tutoria.device-secret';
/** The paired device id, sent as `X-Device-Id` when the guardian exits student mode (M01-R13). */
export const DEVICE_ID_KEY = 'tutoria.device-id';

/** A stored device secret means this device is in student mode. The value never leaves here. */
export async function hasDeviceSecret(kv: SecureKV = secureStore): Promise<boolean> {
  return (await kv.getItem(DEVICE_SECRET_KEY)) !== null;
}

export interface DevicePairing {
  deviceId: string;
  deviceSecret: string;
}

/** Keeps the `POST /v1/devices` result. Only the secure-store adapter ever holds it (M01-R10). */
export interface DevicePairingStore {
  save(pairing: DevicePairing): Promise<void>;
}

export function createDevicePairingStore(kv: SecureKV = secureStore): DevicePairingStore {
  return {
    async save({ deviceId, deviceSecret }) {
      // The id first: a stored secret alone switches the guard to student mode.
      await kv.setItem(DEVICE_ID_KEY, deviceId);
      await kv.setItem(DEVICE_SECRET_KEY, deviceSecret);
    },
  };
}

export const devicePairingStore = createDevicePairingStore();
