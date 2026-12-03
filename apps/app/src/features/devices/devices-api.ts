import type { DevicePlatform } from '@/features/student-mode/student-mode-api';

/** `Device` in the contract (#8). Dates are ISO 8601 instants. */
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
 * The family's student-mode devices in Ajustes (M01-R15). Task 1 wires it to the API client:
 * - `list`: `GET /v1/devices` (`DeviceList`), revoked devices included;
 * - `revoke`: `DELETE /v1/devices/:id`. The device's next call answers `DEVICE_REVOKED` and it
 *   shows the unlinked state (M01-R14).
 */
export interface DevicesApi {
  list(): Promise<ListDevicesResult>;
  revoke(deviceId: string): Promise<RevokeDeviceResult>;
}

const notWired = () => Promise.reject(new Error('Devices API is wired in M01 task 1'));

export const pendingDevicesApi: DevicesApi = { list: notWired, revoke: notWired };
