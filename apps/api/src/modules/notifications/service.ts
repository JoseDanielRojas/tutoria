// Notification endpoints [BE-NOT-01] [BE-NOT-02] (specs/backend.md §4 Devices / Notifications).
import {
  NotificationData,
  NotificationStatus,
  NotificationType,
  type AppNotification,
  type NotificationListQuery,
  type NotificationPreference,
  type NotificationRecipient,
  type PushTokenResponse,
  type RegisterPushTokenRequest,
} from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import type { ApiDeps } from '../../deps.ts';
import type { AuthContext, GuardianAuth, StudentAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { CONFIGURABLE_TYPES, isEnabled, isLocked } from './preferences.ts';
import { registerPushToken } from './privileged/push-tokens.ts';

type MemberAuth = GuardianAuth | StudentAuth;

function member(auth: AuthContext): MemberAuth {
  if (auth.kind !== 'guardian' && auth.kind !== 'student') throw new AppError('FORBIDDEN');
  return auth;
}

function self(auth: MemberAuth): NotificationRecipient {
  return auth.kind === 'guardian'
    ? { kind: 'guardian', profileId: auth.profileId }
    : { kind: 'student', studentId: auth.studentId };
}

/** `POST /v1/push-tokens` (G,S): registers the device's Expo token for the caller. */
export async function addPushToken(
  api: ApiDeps,
  raw: AuthContext,
  body: RegisterPushTokenRequest,
): Promise<PushTokenResponse> {
  const auth = member(raw);
  const recipient = self(auth);
  const deviceId = auth.kind === 'student' ? auth.deviceId : (body.deviceId ?? null);
  const row = await registerPushToken(api.db, {
    familyId: auth.familyId,
    recipient,
    token: body.token,
    platform: body.platform,
    deviceId,
    now: api.now(),
  });
  api.logger.info({ familyId: auth.familyId, pushTokenId: row.id }, 'push token registered');
  return {
    id: row.id,
    platform: row.platform,
    recipient,
    createdAt: row.createdAt.toISOString(),
  };
}

/** `DELETE /v1/push-tokens/:token` (G,S). Idempotent; RLS limits a student to its own tokens. */
export async function removePushToken(
  api: ApiDeps,
  raw: AuthContext,
  token: string,
): Promise<void> {
  const auth = member(raw);
  await withUserContext(api.db, auth.claims, (tx) =>
    tx
      .deleteFrom('push_tokens')
      .where('family_id', '=', auth.familyId)
      .where('expo_token', '=', token)
      .execute(),
  );
}

/** Recipients the caller may see and edit: a guardian itself and the family's students. */
async function editableRecipients(
  api: ApiDeps,
  auth: MemberAuth,
): Promise<NotificationRecipient[]> {
  if (auth.kind === 'student') return [self(auth)];
  const students = await withUserContext(api.db, auth.claims, (tx) =>
    tx
      .selectFrom('students')
      .select('id')
      .where('family_id', '=', auth.familyId)
      .orderBy('created_at')
      .execute(),
  );
  return [self(auth), ...students.map((s) => ({ kind: 'student' as const, studentId: s.id }))];
}

const sameAs = (a: NotificationRecipient, b: NotificationRecipient) =>
  a.kind === 'guardian'
    ? b.kind === 'guardian' && a.profileId === b.profileId
    : b.kind === 'student' && a.studentId === b.studentId;

/** `GET /v1/notification-preferences`: effective push preferences (defaults merged). */
export async function listPreferences(
  api: ApiDeps,
  raw: AuthContext,
): Promise<NotificationPreference[]> {
  const auth = member(raw);
  const recipients = await editableRecipients(api, auth);
  const rows = await withUserContext(api.db, auth.claims, (tx) =>
    tx
      .selectFrom('notification_preferences')
      .select(['recipient_profile_id', 'recipient_student_id', 'type', 'channel', 'enabled'])
      .where('family_id', '=', auth.familyId)
      .execute(),
  );
  return recipients.flatMap((recipient) =>
    CONFIGURABLE_TYPES[recipient.kind].map((type) => ({
      recipient,
      type,
      channel: 'push' as const,
      enabled: isEnabled(rows, recipient, type, 'push'),
    })),
  );
}

/** `PUT /v1/notification-preferences`: upserts; guardians edit themselves and their students. */
export async function putPreferences(
  api: ApiDeps,
  raw: AuthContext,
  preferences: readonly NotificationPreference[],
): Promise<NotificationPreference[]> {
  const auth = member(raw);
  const allowed = await editableRecipients(api, auth);
  for (const [i, p] of preferences.entries()) {
    if (!allowed.some((r) => sameAs(r, p.recipient))) {
      throw new AppError('VALIDATION', undefined, 'Unknown recipient', [
        { path: ['preferences', String(i), 'recipient'], code: 'unknown_reference' },
      ]);
    }
    if (!CONFIGURABLE_TYPES[p.recipient.kind].includes(p.type)) {
      throw new AppError('VALIDATION', undefined, 'Type not available', [
        { path: ['preferences', String(i), 'type'], code: 'not_configurable' },
      ]);
    }
    if (!p.enabled && p.channel === 'push' && isLocked(p.recipient, p.type)) {
      throw new AppError('VALIDATION', undefined, 'Safety alerts cannot be disabled', [
        { path: ['preferences', String(i), 'enabled'], code: 'locked' },
      ]);
    }
  }
  await withUserContext(api.db, auth.claims, async (tx) => {
    for (const p of preferences) {
      await tx
        .insertInto('notification_preferences')
        .values({
          family_id: auth.familyId,
          recipient_profile_id: p.recipient.kind === 'guardian' ? p.recipient.profileId : null,
          recipient_student_id: p.recipient.kind === 'student' ? p.recipient.studentId : null,
          type: p.type,
          channel: p.channel,
          enabled: p.enabled,
        })
        .onConflict((oc) =>
          oc
            .columns(['recipient_profile_id', 'recipient_student_id', 'type', 'channel'])
            .doUpdateSet({ enabled: p.enabled }),
        )
        .execute();
    }
  });
  return listPreferences(api, auth);
}

const DEFAULT_PAGE = 30;

/** `GET /v1/notifications`: the caller's own notifications that are due, newest first. */
export async function listNotifications(
  api: ApiDeps,
  raw: AuthContext,
  query: NotificationListQuery,
): Promise<{ notifications: AppNotification[]; nextBefore: string | null }> {
  const auth = member(raw);
  const limit = query.limit ?? DEFAULT_PAGE;
  const rows = await withUserContext(api.db, auth.claims, (tx) => {
    let q = tx
      .selectFrom('notifications')
      .select([
        'id',
        'type',
        'title',
        'body',
        'data',
        'status',
        'scheduled_for',
        'sent_at',
        'created_at',
      ])
      .where('family_id', '=', auth.familyId)
      .where('status', '<>', 'cancelled')
      .where('scheduled_for', '<=', api.now())
      .orderBy('scheduled_for', 'desc')
      .orderBy('id', 'desc')
      .limit(limit + 1);
    q =
      auth.kind === 'guardian'
        ? q.where('recipient_profile_id', '=', auth.profileId)
        : q.where('recipient_student_id', '=', auth.studentId);
    if (query.before !== undefined) q = q.where('scheduled_for', '<', new Date(query.before));
    return q.execute();
  });
  const page = rows.slice(0, limit);
  const notifications = page.flatMap((r): AppNotification[] => {
    const type = NotificationType.safeParse(r.type);
    if (!type.success) return [];
    return [
      {
        id: r.id,
        type: type.data,
        title: r.title,
        body: r.body,
        data: NotificationData.catch({}).parse(r.data),
        status: NotificationStatus.parse(r.status),
        scheduledFor: r.scheduled_for.toISOString(),
        sentAt: r.sent_at?.toISOString() ?? null,
        createdAt: r.created_at.toISOString(),
      },
    ];
  });
  const last = page.at(-1);
  return {
    notifications,
    nextBefore: rows.length > limit && last ? last.scheduled_for.toISOString() : null,
  };
}
