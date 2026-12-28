// Notification preferences [BE-NOT-02]: defaults per recipient kind, overridden by rows in
// `notification_preferences`. Pure.
import type {
  NotificationChannel,
  NotificationRecipient,
  NotificationType,
} from '@tutoria/contracts';

/** BE-NOT-02 defaults (push). Everything else is opt-in. */
export const DEFAULT_ENABLED: Readonly<
  Record<NotificationRecipient['kind'], readonly NotificationType[]>
> = {
  student: ['daily_session'],
  guardian: ['exam_upcoming', 'achievement', 'pillar_to_reinforce', 'safety', 'new_notice'],
};

/** Types each recipient kind can receive (and so can configure). */
export const CONFIGURABLE_TYPES: Readonly<
  Record<NotificationRecipient['kind'], readonly NotificationType[]>
> = {
  student: ['daily_session', 'exam_upcoming', 'plan_updated', 'achievement'],
  guardian: [
    'daily_session',
    'exam_upcoming',
    'plan_updated',
    'achievement',
    'pillar_to_reinforce',
    'safety',
    'new_notice',
    'weekly_summary',
  ],
};

export interface PreferenceRow {
  recipient_profile_id: string | null;
  recipient_student_id: string | null;
  type: string;
  channel: NotificationChannel;
  enabled: boolean;
}

export function sameRecipient(row: PreferenceRow, r: NotificationRecipient): boolean {
  return r.kind === 'guardian'
    ? row.recipient_profile_id === r.profileId
    : row.recipient_student_id === r.studentId;
}

/**
 * Safety alerts to guardians cannot be turned off (scope §6.3: the guardian is notified
 * immediately); the API rejects disabling them.
 */
export function isLocked(recipient: NotificationRecipient, type: NotificationType): boolean {
  return recipient.kind === 'guardian' && type === 'safety';
}

/** Whether `type` on `channel` is enabled for the recipient (stored row, else the default). */
export function isEnabled(
  rows: readonly PreferenceRow[],
  recipient: NotificationRecipient,
  type: NotificationType,
  channel: NotificationChannel = 'push',
): boolean {
  if (channel === 'push' && isLocked(recipient, type)) return true;
  const row = rows.find(
    (p) => sameRecipient(p, recipient) && p.type === type && p.channel === channel,
  );
  if (row) return row.enabled;
  return channel === 'push' && DEFAULT_ENABLED[recipient.kind].includes(type);
}
