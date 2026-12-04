// Student-mode credentials (BE-AUTH-04..06, DB-11, DB-14). These run before any claims exist:
// the device is found by its id (primary key) and every following query is filtered by the
// device row's family_id (DB-04). Secrets are compared and stored as SHA-256 only.
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import { hashOpaqueSecret, newOpaqueSecret } from '../../../lib/pin.ts';

export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

export interface LoginDevice {
  id: string;
  familyId: string;
  secretHash: string;
  revoked: boolean;
}

export async function findDevice(db: Db, deviceId: string): Promise<LoginDevice | null> {
  const row = await withServiceRole(
    db,
    { actor: 'auth', familyId: null, reason: 'auth.device_lookup' },
    (tx) =>
      tx
        .selectFrom('devices')
        .select(['id', 'family_id', 'refresh_token_hash', 'revoked_at'])
        .where('id', '=', deviceId)
        .executeTakeFirst(),
  );
  return row
    ? {
        id: row.id,
        familyId: row.family_id,
        secretHash: row.refresh_token_hash,
        revoked: row.revoked_at !== null,
      }
    : null;
}

/** The student's PIN hash, only within the device's family. */
export async function findStudentPin(
  db: Db,
  familyId: string,
  studentId: string,
): Promise<{ pinHash: string | null } | null> {
  const row = await withServiceRole(
    db,
    { actor: 'auth', familyId, reason: 'auth.student_pin' },
    (tx, scope) =>
      tx
        .selectFrom('students')
        .select('pin_hash')
        .where('id', '=', studentId)
        .where('family_id', '=', scope.familyId ?? '')
        .executeTakeFirst(),
  );
  return row ? { pinHash: row.pin_hash } : null;
}

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
}

export interface SessionSubject {
  familyId: string;
  deviceId: string;
  studentId: string;
}

/** Issues a refresh token and marks the device as seen. */
export async function issueRefreshToken(
  db: Db,
  subject: SessionSubject,
  now: Date,
): Promise<IssuedRefreshToken> {
  return withServiceRole(
    db,
    { actor: 'auth', familyId: subject.familyId, reason: 'auth.issue_refresh' },
    async (tx, scope) => {
      const familyId = scope.familyId ?? '';
      const token = newOpaqueSecret();
      const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000);
      await tx
        .insertInto('student_refresh_tokens')
        .values({
          family_id: familyId,
          device_id: subject.deviceId,
          student_id: subject.studentId,
          token_hash: hashOpaqueSecret(token),
          expires_at: expiresAt,
        })
        .execute();
      await tx
        .updateTable('devices')
        .set({ last_seen_at: now })
        .where('id', '=', subject.deviceId)
        .where('family_id', '=', familyId)
        .execute();
      return { token, expiresAt };
    },
  );
}

export type RotateResult =
  | { result: 'ok'; subject: SessionSubject; refresh: IssuedRefreshToken }
  | { result: 'invalid' | 'device_revoked' | 'reused'; subject?: SessionSubject };

/**
 * Single-use rotation [BE-AUTH-06]. A rotated token presented again revokes every token of
 * that student on that device (stolen-token detection).
 */
export async function rotateRefreshToken(db: Db, token: string, now: Date): Promise<RotateResult> {
  const tokenHash = hashOpaqueSecret(token);
  return withServiceRole(
    db,
    { actor: 'auth', familyId: null, reason: 'auth.rotate_refresh' },
    async (tx) => {
      const row = await tx
        .selectFrom('student_refresh_tokens as t')
        .innerJoin('devices as d', (j) =>
          j.onRef('d.id', '=', 't.device_id').onRef('d.family_id', '=', 't.family_id'),
        )
        .select([
          't.id',
          't.family_id',
          't.device_id',
          't.student_id',
          't.expires_at',
          't.rotated_at',
          't.revoked_at',
          'd.revoked_at as device_revoked_at',
        ])
        .where('t.token_hash', '=', tokenHash)
        .forUpdate()
        .executeTakeFirst();
      if (!row) return { result: 'invalid' };
      const subject = {
        familyId: row.family_id,
        deviceId: row.device_id,
        studentId: row.student_id,
      };
      if (row.device_revoked_at !== null) return { result: 'device_revoked', subject };
      if (row.revoked_at !== null || row.expires_at.getTime() <= now.getTime()) {
        return { result: 'invalid', subject };
      }
      if (row.rotated_at !== null) {
        await tx
          .updateTable('student_refresh_tokens')
          .set({ revoked_at: now })
          .where('family_id', '=', row.family_id)
          .where('device_id', '=', row.device_id)
          .where('student_id', '=', row.student_id)
          .where('revoked_at', 'is', null)
          .execute();
        return { result: 'reused', subject };
      }
      await tx
        .updateTable('student_refresh_tokens')
        .set({ rotated_at: now })
        .where('id', '=', row.id)
        .execute();
      const next = newOpaqueSecret();
      const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000);
      await tx
        .insertInto('student_refresh_tokens')
        .values({
          family_id: row.family_id,
          device_id: row.device_id,
          student_id: row.student_id,
          token_hash: hashOpaqueSecret(next),
          expires_at: expiresAt,
        })
        .execute();
      await tx
        .updateTable('devices')
        .set({ last_seen_at: now })
        .where('id', '=', row.device_id)
        .where('family_id', '=', row.family_id)
        .execute();
      return { result: 'ok', subject, refresh: { token: next, expiresAt } };
    },
  );
}

/**
 * After a device is revoked [BE-AUTH-06]: revoke its student refresh tokens and delete its
 * `pin_attempts`. Access tokens die on their next request (device check in the middleware).
 */
export async function revokeDeviceCredentials(
  db: Db,
  familyId: string,
  deviceId: string,
  now: Date,
): Promise<void> {
  await withServiceRole(
    db,
    { actor: 'auth', familyId, reason: 'auth.revoke_device' },
    async (tx, scope) => {
      const fam = scope.familyId ?? '';
      await tx
        .updateTable('student_refresh_tokens')
        .set({ revoked_at: now })
        .where('family_id', '=', fam)
        .where('device_id', '=', deviceId)
        .where('revoked_at', 'is', null)
        .execute();
      await tx
        .deleteFrom('pin_attempts')
        .where('family_id', '=', fam)
        .where('device_id', '=', deviceId)
        .execute();
    },
  );
}
