import {
  DevicePlatform,
  type Device,
  type PairDeviceRequest,
  type PairDeviceResponse,
} from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import type { ApiDeps } from '../../deps.ts';
import type { GuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { hashOpaqueSecret, newOpaqueSecret } from '../../lib/pin.ts';
import { revokeDeviceCredentials } from '../auth/privileged/student-sessions.ts';
import { listStudents } from '../students/repo.ts';

/**
 * `POST /v1/devices` [BE-AUTH-04]: pairs the current device for student mode. Requires the
 * guardian PIN (M01-R09). The device secret is returned once and stored as SHA-256.
 */
export async function pairDevice(
  api: ApiDeps,
  auth: GuardianAuth,
  body: PairDeviceRequest,
): Promise<PairDeviceResponse> {
  const deviceSecret = newOpaqueSecret();
  const result = await withUserContext(api.db, auth.claims, async (tx) => {
    const profile = await tx
      .selectFrom('profiles')
      .select('pin_hash')
      .where('id', '=', auth.profileId)
      .executeTakeFirst();
    if (!profile?.pin_hash) {
      throw new AppError('CONFLICT', undefined, 'Guardian PIN not set', {
        reason: 'guardian_pin_missing',
      });
    }
    const device = await tx
      .insertInto('devices')
      .values({
        family_id: auth.familyId,
        paired_by: auth.profileId,
        name: body.name,
        platform: body.platform,
        refresh_token_hash: hashOpaqueSecret(deviceSecret),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const students = await listStudents(tx);
    return {
      deviceId: device.id,
      deviceSecret,
      students: students.map((s) => ({ id: s.id, displayName: s.displayName, avatar: s.avatar })),
    };
  });
  api.logger.info({ familyId: auth.familyId, deviceId: result.deviceId }, 'device paired');
  return result;
}

/** `GET /v1/devices` [BE-AUTH-04]. */
export async function listDevices(api: ApiDeps, auth: GuardianAuth): Promise<Device[]> {
  const rows = await withUserContext(api.db, auth.claims, (tx) =>
    tx
      .selectFrom('devices')
      .select(['id', 'name', 'platform', 'created_at', 'last_seen_at', 'revoked_at'])
      .orderBy('created_at', 'desc')
      .orderBy('id')
      .execute(),
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    platform: DevicePlatform.parse(r.platform),
    createdAt: r.created_at.toISOString(),
    lastSeenAt: r.last_seen_at?.toISOString() ?? null,
    revokedAt: r.revoked_at?.toISOString() ?? null,
  }));
}

/**
 * `DELETE /v1/devices/:id` [BE-AUTH-06]: revokes the device (ownership checked under RLS), then
 * its student tokens and lockouts. Idempotent.
 */
export async function revokeDevice(api: ApiDeps, auth: GuardianAuth, id: string): Promise<void> {
  const now = api.now();
  const device = await withUserContext(api.db, auth.claims, async (tx) => {
    const found = await tx
      .selectFrom('devices')
      .select(['id', 'revoked_at'])
      .where('id', '=', id)
      .executeTakeFirst();
    if (found && found.revoked_at === null) {
      await tx.updateTable('devices').set({ revoked_at: now }).where('id', '=', id).execute();
    }
    return found;
  });
  if (!device) throw new AppError('NOT_FOUND');
  await revokeDeviceCredentials(api.db, auth.familyId, id, now);
  api.logger.info({ familyId: auth.familyId, deviceId: id }, 'device revoked');
}
