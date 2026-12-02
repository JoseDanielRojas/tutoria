import { secureStore } from '@/platform/secure-store';

/** Where the paired device secret lives (M01-R10). Written by task 9, cleared on `DEVICE_REVOKED`. */
export const DEVICE_SECRET_KEY = 'tutoria.device-secret';

/** A stored device secret means this device is in student mode. The value never leaves here. */
export async function hasDeviceSecret(): Promise<boolean> {
  return (await secureStore.getItem(DEVICE_SECRET_KEY)) !== null;
}
