// `notify.schedule` (nightly, 03:00 family timezone, after the 02:00 plan regeneration)
// [BE-NOT-01] [BE-NOT-02]: creates today's `daily_session` reminders for students with study
// time today, and `exam_upcoming` reminders 3 days and 1 day before each exam. Idempotent via
// dedupe keys. Service role, per family, filtered by family_id (DB-04).
import { withServiceRole } from '@tutoria/db/service';
import {
  addLocalDays,
  allowedWindows,
  localDateOf,
  weekdayOfLocalDate,
  zonedToUtc,
} from '@tutoria/engine';
import { sql } from 'kysely';
import {
  enqueueNotifications,
  guardianProfileIds,
  type NotificationDraft,
} from '../modules/notifications/effects.ts';
import { loadAvailability, loadFamilyClock, weekStartOf } from '../modules/planner/repo.ts';
import type { WorkerDeps } from './deps.ts';
import { familiesAtLocalHour } from './schedule.ts';

export const NOTIFY_SCHEDULE_HOUR = 3;
/** BE-NOT-01: exam reminders 3 days and 1 day before. */
export const EXAM_REMINDER_DAYS = [3, 1] as const;
/** Local time of exam reminders (after school). */
export const EXAM_REMINDER_MINUTE = 17 * 60;
/** Daily session reminder lead time before the first task of the day. */
export const DAILY_LEAD_MINUTES = 10;

/** Creates the reminders of one family for its current local day. Returns rows created. */
export async function scheduleFamilyReminders(deps: WorkerDeps, familyId: string): Promise<number> {
  const now = deps.now();
  return withServiceRole(
    deps.db,
    { actor: 'worker', familyId, reason: 'notify.schedule' },
    async (tx) => {
      const clock = await loadFamilyClock(tx, familyId);
      const tz = clock.timezone;
      const today = localDateOf(now, tz);
      const dayStart = zonedToUtc(today, 0, tz);
      const dayEnd = zonedToUtc(addLocalDays(today, 1), 0, tz);
      const drafts: NotificationDraft[] = [];
      const students = await tx
        .selectFrom('students')
        .select('id')
        .where('family_id', '=', familyId)
        .orderBy('created_at')
        .execute();

      // daily_session: first pending task of today's active plan, else the first study slot.
      for (const s of students) {
        const tasks = await tx
          .selectFrom('study_tasks as t')
          .innerJoin('study_plans as p', 'p.id', 't.plan_id')
          .select(['t.scheduled_for', 't.duration_minutes'])
          .where('t.family_id', '=', familyId)
          .where('t.student_id', '=', s.id)
          .where('t.status', '=', 'pending')
          .where('p.status', '<>', 'superseded')
          .where('p.week_start', '=', sql<Date>`${weekStartOf(today)}::date`)
          .where('t.scheduled_for', '>=', dayStart)
          .where('t.scheduled_for', '<', dayEnd)
          .orderBy('t.scheduled_for')
          .execute();
        let start: Date | null = tasks[0]?.scheduled_for ?? null;
        const minutes = tasks.reduce((sum, t) => sum + t.duration_minutes, 0);
        if (start === null) {
          const availability = await loadAvailability(tx, familyId, s.id);
          const first = allowedWindows(
            weekdayOfLocalDate(today),
            availability,
            clock.quietHours,
          )[0];
          start = first ? zonedToUtc(today, first[0], tz) : null;
        }
        if (start === null) continue; // no study time today
        const at = new Date(Math.max(start.getTime() - DAILY_LEAD_MINUTES * 60_000, now.getTime()));
        drafts.push({
          recipient: { kind: 'student', studentId: s.id },
          type: 'daily_session',
          ...(minutes > 0 ? { params: { minutes } } : {}),
          data: { screen: 'today', studentId: s.id },
          dedupeKey: `daily_session:${s.id}:${today}`,
          scheduledFor: at,
        });
      }

      // exam_upcoming: exams whose local date is today + 3 or today + 1.
      const guardians = await guardianProfileIds(tx, familyId);
      for (const days of EXAM_REMINDER_DAYS) {
        const target = addLocalDays(today, days);
        const exams = await tx
          .selectFrom('school_events as e')
          .leftJoin('subjects as sub', 'sub.id', 'e.subject_id')
          .select([
            'e.id',
            'sub.name_es',
            sql<
              string[]
            >`array(select s.student_id from school_event_students s where s.event_id = e.id)`.as(
              'student_ids',
            ),
          ])
          .where('e.family_id', '=', familyId)
          .where('e.type', '=', 'exam')
          .where('e.status', '=', 'confirmed')
          .where('e.starts_at', '>=', zonedToUtc(target, 0, tz))
          .where('e.starts_at', '<', zonedToUtc(addLocalDays(target, 1), 0, tz))
          .execute();
        const at = new Date(
          Math.max(zonedToUtc(today, EXAM_REMINDER_MINUTE, tz).getTime(), now.getTime()),
        );
        for (const e of exams) {
          const base = {
            type: 'exam_upcoming' as const,
            params: { subject: e.name_es, days },
            scheduledFor: at,
          };
          for (const profileId of guardians) {
            drafts.push({
              ...base,
              recipient: { kind: 'guardian', profileId },
              data: { screen: 'event', eventId: e.id },
              dedupeKey: `exam_upcoming:${e.id}:${profileId}:${days}`,
            });
          }
          for (const studentId of e.student_ids) {
            drafts.push({
              ...base,
              recipient: { kind: 'student', studentId },
              data: { screen: 'event', eventId: e.id, studentId },
              dedupeKey: `exam_upcoming:${e.id}:${studentId}:${days}`,
            });
          }
        }
      }
      return enqueueNotifications(tx, familyId, drafts);
    },
  );
}

/** Cron (hourly): families where it is 03:00 now get today's reminders. */
export async function runNotifySchedule(deps: WorkerDeps): Promise<number> {
  const families = await familiesAtLocalHour(deps, NOTIFY_SCHEDULE_HOUR, 'notify.schedule');
  let created = 0;
  for (const f of families) created += await scheduleFamilyReminders(deps, f.id);
  return created;
}
