// Push token registration [BE-NOT-03] [BE-NOT-04]. One Expo token per app install, and a device
// switches between guardian and student mode, so registering may move a token from one family
// member to another. The caller's RLS cannot see the other member's row (a student cannot see
// the guardian's), hence the service role, always filtered by family_id (DB-04).
import { DevicePlatform, type NotificationRecipient } from '@tutoria/contracts';
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import { AppError } from '../../../lib/errors.ts';

export interface RegisteredToken {
  id: string;
  platform: 'ios' | 'android' | 'web';
  createdAt: Date;
}

export async function registerPushToken(
  db: Db,
  input: {
    familyId: string;
    recipient: NotificationRecipient;
    token: string;
    platform: 'ios' | 'android' | 'web';
    deviceId: string | null;
    now: Date;
  },
): Promise<RegisteredToken> {
  return withServiceRole(
    db,
    { actor: 'notify', familyId: input.familyId, reason: 'push_tokens.register' },
    async (tx) => {
      if (input.deviceId !== null) {
        const device = await tx
          .selectFrom('devices')
          .select('id')
          .where('family_id', '=', input.familyId)
          .where('id', '=', input.deviceId)
          .where('revoked_at', 'is', null)
          .executeTakeFirst();
        if (!device) {
          throw new AppError('VALIDATION', undefined, 'Unknown device', [
            { path: ['deviceId'], code: 'unknown_reference' },
          ]);
        }
      }
      const owner = {
        profile_id: input.recipient.kind === 'guardian' ? input.recipient.profileId : null,
        student_id: input.recipient.kind === 'student' ? input.recipient.studentId : null,
        device_id: input.deviceId,
        platform: input.platform,
        disabled_at: null,
        created_at: input.now,
      };
      const row = await tx
        .insertInto('push_tokens')
        .values({ ...owner, family_id: input.familyId, expo_token: input.token })
        .onConflict((oc) =>
          oc
            .column('expo_token')
            .doUpdateSet(owner)
            // Never take over a token registered by another family.
            .where('push_tokens.family_id', '=', input.familyId),
        )
        .returning(['id', 'platform', 'created_at'])
        .executeTakeFirst();
      if (!row) {
        throw new AppError('CONFLICT', undefined, 'Token registered elsewhere', {
          reason: 'token_in_use',
        });
      }
      return {
        id: row.id,
        platform: DevicePlatform.parse(row.platform),
        createdAt: row.created_at,
      };
    },
  );
}
