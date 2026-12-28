// Devices for student mode (BE-AUTH-04, BE-AUTH-06, DB-11). Contract change: reviewed by both developers.
import { z } from 'zod';
import { AvatarId, DevicePlatform, Id, IsoDateTime } from './common.ts';

/** `POST /v1/devices` body (guardian session; requires the guardian PIN to be set). */
export const PairDeviceRequest = z
  .object({ name: z.string().trim().min(1).max(60), platform: DevicePlatform })
  .strict();
export type PairDeviceRequest = z.infer<typeof PairDeviceRequest>;

/** A student as shown on the student-mode profile picker (M01-R11). */
export const DeviceStudent = z.object({
  id: Id,
  displayName: z.string(),
  avatar: AvatarId.nullable(),
});
export type DeviceStudent = z.infer<typeof DeviceStudent>;

/**
 * `POST /v1/devices` response. `deviceSecret` is shown once: store it only in secure storage
 * (M01-R10). `students` seeds the profile picker.
 */
export const PairDeviceResponse = z.object({
  deviceId: Id,
  deviceSecret: z.string().min(32),
  students: z.array(DeviceStudent),
});
export type PairDeviceResponse = z.infer<typeof PairDeviceResponse>;

export const Device = z.object({
  id: Id,
  name: z.string(),
  platform: DevicePlatform,
  createdAt: IsoDateTime,
  lastSeenAt: IsoDateTime.nullable(),
  revokedAt: IsoDateTime.nullable(),
});
export type Device = z.infer<typeof Device>;

/** `GET /v1/devices` response. */
export const DeviceList = z.object({ devices: z.array(Device) });
export type DeviceList = z.infer<typeof DeviceList>;
