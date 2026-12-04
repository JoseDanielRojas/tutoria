import { appM1 } from '@/api/app';
import { offlineOrUnknown, type M1Api } from '@/api/m1';
import type { DevicePlatform } from '@/features/student-mode/student-mode-api';

/** `Device` in the contract. Dates are ISO 8601 instants. */
export interface Device {
  id: string;
  name: string;
  platform: DevicePlatform;
  createdAt: string;
  lastSeenAt: string | null;
  revokedAt: string | null;
}

export type DevicesError = 'offline' | 'unknown';

export type ListDevicesResult =
  { ok: true; devices: Device[] } | { ok: false; error: DevicesError };

export type RevokeDeviceResult = { ok: true } | { ok: false; error: DevicesError };

/**
 * The family's student-mode devices in Ajustes (M01-R15):
 * - `list`: `GET /v1/devices` (`DeviceList`), revoked devices included;
 * - `revoke`: `DELETE /v1/devices/:id`. The device's next call answers `DEVICE_REVOKED` and it
 *   shows the unlinked state (M01-R14).
 */
export interface DevicesApi {
  list(): Promise<ListDevicesResult>;
  revoke(deviceId: string): Promise<RevokeDeviceResult>;
}

export function createDevicesApi(m1: M1Api): DevicesApi {
  return {
    async list() {
      const result = await m1.listDevices();
      return result.ok
        ? { ok: true, devices: result.data.devices }
        : { ok: false, error: offlineOrUnknown(result.error) };
    },
    async revoke(deviceId) {
      const result = await m1.revokeDevice(deviceId);
      return result.ok ? { ok: true } : { ok: false, error: offlineOrUnknown(result.error) };
    },
  };
}

export const devicesApi = createDevicesApi(appM1);
