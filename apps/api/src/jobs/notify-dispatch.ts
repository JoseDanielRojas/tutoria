// `notify.dispatch` (every minute) [BE-NOT-03] [BE-NOT-04]: sends due `scheduled` push
// notifications. Per notification, in order:
//   1. preference now disabled → `cancelled`
//   2. inside quiet hours (family timezone) → rescheduled to the end of quiet hours,
//      except `safety` with severity `high`
//   3. daily cap reached (students.max_notifications_per_day; guardians
//      app_settings.notifications.defaultMaxPerDay; `safety` never capped) → `suppressed`
//   4. no active push token → `failed` (`no_push_tokens`)
//   5. Expo push; DeviceNotRegistered tokens are disabled; any accepted ticket → `sent`
// Rows are locked with SKIP LOCKED, so concurrent dispatchers never double-send. Service role,
// each family in its own transaction filtered by family_id (DB-04). Errors stored as codes only.
import type { NotificationRecipient, NotificationType } from '@tutoria/contracts';
import { NotificationType as NotificationTypeSchema } from '@tutoria/contracts';
import { withServiceRole } from '@tutoria/db/service';
import { z } from 'zod';
import { safeErrorFields } from '../lib/logger.ts';
import { DEVICE_NOT_REGISTERED, type PushMessage } from '../lib/push.ts';
import { isEnabled } from '../modules/notifications/preferences.ts';
import {
  bypassesQuietHours,
  quietHoursEnd,
  startOfLocalDay,
} from '../modules/notifications/timing.ts';
import type { WorkerDeps } from './deps.ts';

const NotificationSettings = z
  .object({ defaultMaxPerDay: z.number().int().min(0).max(50) })
  .catch({ defaultMaxPerDay: 3 });

const DeepLink = z.record(z.string(), z.union([z.string(), z.number(), z.null()])).catch({});

export interface DispatchStats {
  sent: number;
  rescheduled: number;
  suppressed: number;
  cancelled: number;
  failed: number;
}

export async function runNotifyDispatch(
  deps: WorkerDeps,
  options: { batchSize?: number } = {},
): Promise<DispatchStats> {
  const now = deps.now();
  const stats: DispatchStats = { sent: 0, rescheduled: 0, suppressed: 0, cancelled: 0, failed: 0 };
  const due = await withServiceRole(
    deps.db,
    { actor: 'worker', familyId: null, reason: 'notify.dispatch' },
    (tx) =>
      tx
        .selectFrom('notifications')
        .select(['family_id'])
        .distinct()
        .where('status', '=', 'scheduled')
        .where('channel', '=', 'push')
        .where('scheduled_for', '<=', now)
        .limit(options.batchSize ?? 500)
        .execute(),
  );
  for (const { family_id: familyId } of due) {
    try {
      await dispatchFamily(deps, familyId, now, stats);
    } catch (err) {
      deps.logger.error({ familyId, ...safeErrorFields(err) }, 'notify.dispatch family failed');
    }
  }
  if (Object.values(stats).some((n) => n > 0)) deps.logger.info({ ...stats }, 'notify.dispatch');
  return stats;
}

async function dispatchFamily(
  deps: WorkerDeps,
  familyId: string,
  now: Date,
  stats: DispatchStats,
): Promise<void> {
  await withServiceRole(
    deps.db,
    { actor: 'worker', familyId, reason: 'notify.dispatch' },
    async (tx) => {
      const rows = await tx
        .selectFrom('notifications')
        .select([
          'id',
          'type',
          'title',
          'body',
          'data',
          'recipient_profile_id',
          'recipient_student_id',
        ])
        .where('family_id', '=', familyId)
        .where('status', '=', 'scheduled')
        .where('channel', '=', 'push')
        .where('scheduled_for', '<=', now)
        .orderBy('scheduled_for')
        .orderBy('id')
        .forUpdate()
        .skipLocked()
        .execute();
      if (rows.length === 0) return;
      const [family, settings, prefs, students] = await Promise.all([
        tx
          .selectFrom('families')
          .select(['timezone', 'quiet_hours_start', 'quiet_hours_end'])
          .where('id', '=', familyId)
          .executeTakeFirstOrThrow(),
        tx
          .selectFrom('app_settings')
          .select('value')
          .where('key', '=', 'notifications')
          .executeTakeFirst(),
        tx
          .selectFrom('notification_preferences')
          .select(['recipient_profile_id', 'recipient_student_id', 'type', 'channel', 'enabled'])
          .where('family_id', '=', familyId)
          .execute(),
        tx
          .selectFrom('students')
          .select(['id', 'max_notifications_per_day'])
          .where('family_id', '=', familyId)
          .execute(),
      ]);
      const guardianMax = NotificationSettings.parse(settings?.value ?? {}).defaultMaxPerDay;
      const quiet = { start: family.quiet_hours_start, end: family.quiet_hours_end };
      const quietEnd = quietHoursEnd(now, family.timezone, quiet);
      const dayStart = startOfLocalDay(now, family.timezone);
      const sentToday = new Map<string, number>();

      const setStatus = (
        id: string,
        status: 'sent' | 'suppressed' | 'cancelled' | 'failed',
        error: string | null = null,
      ) =>
        tx
          .updateTable('notifications')
          .set({ status, error, ...(status === 'sent' ? { sent_at: now } : {}) })
          .where('family_id', '=', familyId)
          .where('id', '=', id)
          .execute();

      for (const n of rows) {
        const type = NotificationTypeSchema.safeParse(n.type);
        const recipient: NotificationRecipient | null =
          n.recipient_profile_id !== null
            ? { kind: 'guardian', profileId: n.recipient_profile_id }
            : n.recipient_student_id !== null
              ? { kind: 'student', studentId: n.recipient_student_id }
              : null;
        if (!type.success || recipient === null) {
          await setStatus(n.id, 'failed', 'invalid_notification');
          stats.failed++;
          continue;
        }
        const notificationType: NotificationType = type.data;

        // 1. Preferences
        if (!isEnabled(prefs, recipient, notificationType, 'push')) {
          await setStatus(n.id, 'cancelled', 'preference_disabled');
          stats.cancelled++;
          continue;
        }

        // 2. Quiet hours
        if (quietEnd !== null && !bypassesQuietHours(notificationType, n.data)) {
          await tx
            .updateTable('notifications')
            .set({ scheduled_for: quietEnd })
            .where('family_id', '=', familyId)
            .where('id', '=', n.id)
            .execute();
          stats.rescheduled++;
          continue;
        }

        // 3. Daily cap
        const key =
          recipient.kind === 'guardian' ? `g:${recipient.profileId}` : `s:${recipient.studentId}`;
        if (notificationType !== 'safety') {
          if (!sentToday.has(key)) {
            let q = tx
              .selectFrom('notifications')
              .select((eb) => eb.fn.countAll<string>().as('n'))
              .where('family_id', '=', familyId)
              .where('status', '=', 'sent')
              .where('type', '<>', 'safety')
              .where('sent_at', '>=', dayStart);
            q =
              recipient.kind === 'guardian'
                ? q.where('recipient_profile_id', '=', recipient.profileId)
                : q.where('recipient_student_id', '=', recipient.studentId);
            sentToday.set(key, Number((await q.executeTakeFirstOrThrow()).n));
          }
          const max =
            recipient.kind === 'student'
              ? (students.find((s) => s.id === recipient.studentId)?.max_notifications_per_day ??
                guardianMax)
              : guardianMax;
          if ((sentToday.get(key) ?? 0) >= max) {
            await setStatus(n.id, 'suppressed', 'daily_limit');
            stats.suppressed++;
            continue;
          }
        }

        // 4. Tokens
        let tq = tx
          .selectFrom('push_tokens')
          .select(['id', 'expo_token'])
          .where('family_id', '=', familyId)
          .where('disabled_at', 'is', null);
        tq =
          recipient.kind === 'guardian'
            ? tq.where('profile_id', '=', recipient.profileId)
            : tq.where('student_id', '=', recipient.studentId);
        const tokens = await tq.execute();
        if (tokens.length === 0) {
          await setStatus(n.id, 'failed', 'no_push_tokens');
          stats.failed++;
          continue;
        }

        // 5. Send
        const data = DeepLink.parse(n.data);
        const messages: PushMessage[] = tokens.map((t) => ({
          to: t.expo_token,
          title: n.title,
          body: n.body,
          data: { ...data, notificationId: n.id },
        }));
        let tickets;
        try {
          tickets = await deps.push.send(messages);
        } catch (err) {
          deps.logger.warn(
            { familyId, notificationId: n.id, ...safeErrorFields(err) },
            'push failed',
          );
          await setStatus(n.id, 'failed', 'push_unavailable');
          stats.failed++;
          continue;
        }
        const dead = tokens.filter((_, i) => {
          const t = tickets[i];
          return t?.status === 'error' && t.error === DEVICE_NOT_REGISTERED;
        });
        if (dead.length > 0) {
          await tx
            .updateTable('push_tokens')
            .set({ disabled_at: now })
            .where('family_id', '=', familyId)
            .where(
              'id',
              'in',
              dead.map((t) => t.id),
            )
            .execute();
        }
        if (tickets.some((t) => t.status === 'ok')) {
          await setStatus(n.id, 'sent');
          sentToday.set(key, (sentToday.get(key) ?? 0) + 1);
          stats.sent++;
        } else {
          const firstError = tickets.find((t) => t.status === 'error');
          await setStatus(
            n.id,
            'failed',
            firstError?.status === 'error' ? firstError.error.slice(0, 60) : 'push_failed',
          );
          stats.failed++;
        }
      }
    },
  );
}
