// M10 notifications (specs/backend.md §4 Devices/Notifications, §12 BE-NOT-01..04).
// Contract change: reviewed by both developers (CLAUDE.md).
import { z } from 'zod';
import { DevicePlatform, Id, IsoDateTime } from '../m1/common.ts';

/** BE-NOT-01. `new_notice` and `weekly_summary` are Phase 2. */
export const NotificationType = z.enum([
  'daily_session',
  'exam_upcoming',
  'plan_updated',
  'achievement',
  'pillar_to_reinforce',
  'safety',
  'new_notice',
  'weekly_summary',
]);
export type NotificationType = z.infer<typeof NotificationType>;

export const NotificationChannel = z.enum(['push', 'email', 'whatsapp']);
export type NotificationChannel = z.infer<typeof NotificationChannel>;

export const NotificationStatus = z.enum([
  'scheduled',
  'sent',
  'suppressed',
  'failed',
  'cancelled',
]);
export type NotificationStatus = z.infer<typeof NotificationStatus>;

/** Who receives a notification: a guardian profile or a student. */
export const NotificationRecipient = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('guardian'), profileId: Id }).strict(),
  z.object({ kind: z.literal('student'), studentId: Id }).strict(),
]);
export type NotificationRecipient = z.infer<typeof NotificationRecipient>;

/** Expo push token as issued by expo-notifications. */
export const ExpoPushToken = z
  .string()
  .max(200)
  .regex(/^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$/, 'Invalid Expo push token');

/**
 * `POST /v1/push-tokens` (guardian or student session): registers this device's token for the
 * caller. Registering a token already held by another member of the family moves it.
 */
export const RegisterPushTokenRequest = z
  .object({ token: ExpoPushToken, platform: DevicePlatform, deviceId: Id.optional() })
  .strict();
export type RegisterPushTokenRequest = z.infer<typeof RegisterPushTokenRequest>;

export const PushTokenResponse = z.object({
  id: Id,
  platform: DevicePlatform,
  recipient: NotificationRecipient,
  createdAt: IsoDateTime,
});
export type PushTokenResponse = z.infer<typeof PushTokenResponse>;

/** One effective preference (defaults from BE-NOT-02 when the recipient never changed it). */
export const NotificationPreference = z.object({
  recipient: NotificationRecipient,
  type: NotificationType,
  channel: NotificationChannel,
  enabled: z.boolean(),
});
export type NotificationPreference = z.infer<typeof NotificationPreference>;

/** `GET /v1/notification-preferences`: guardian → own + every student's; student → own. */
export const NotificationPreferenceList = z.object({
  preferences: z.array(NotificationPreference),
});
export type NotificationPreferenceList = z.infer<typeof NotificationPreferenceList>;

/**
 * `PUT /v1/notification-preferences`: upserts the listed preferences. A guardian may edit its
 * own and its students' preferences; a student only its own.
 */
export const PutNotificationPreferencesRequest = z
  .object({ preferences: z.array(NotificationPreference).min(1).max(100) })
  .strict();
export type PutNotificationPreferencesRequest = z.infer<typeof PutNotificationPreferencesRequest>;

/** Deep-link data (ids only). */
export const NotificationData = z.record(z.string(), z.union([z.string(), z.number(), z.null()]));
export type NotificationData = z.infer<typeof NotificationData>;

export const AppNotification = z.object({
  id: Id,
  type: NotificationType,
  title: z.string(),
  body: z.string(),
  data: NotificationData,
  status: NotificationStatus,
  scheduledFor: IsoDateTime,
  sentAt: IsoDateTime.nullable(),
  createdAt: IsoDateTime,
});
export type AppNotification = z.infer<typeof AppNotification>;

/** `GET /v1/notifications?limit&before`: the caller's own notifications, newest first. */
export const NotificationListQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).optional(),
    before: IsoDateTime.optional(),
  })
  .strict();
export type NotificationListQuery = z.infer<typeof NotificationListQuery>;

export const NotificationList = z.object({
  notifications: z.array(AppNotification),
  /** Pass as `before` to get the next page; null at the end. */
  nextBefore: IsoDateTime.nullable(),
});
export type NotificationList = z.infer<typeof NotificationList>;
