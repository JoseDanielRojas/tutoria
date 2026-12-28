// Study activity of one student (BE-ENG-05 weekly goal, progress streak and weekly minutes).
// Works on any transaction (RLS or service) and always filters by student id. Day logic uses the
// family timezone (BE-X-09).
import type { DB } from '@tutoria/db';
import { addLocalDays, localDateOf, weekdayOfLocalDate, zonedToUtc } from '@tutoria/engine';
import { sql, type Transaction } from 'kysely';

type Tx = Transaction<DB>;

/** An assessment counts for at most this long (an abandoned tab is not study time). */
export const MAX_ASSESSMENT_MINUTES = 60;

/** Monday (local date) of the week containing `at`, and its UTC start instant. */
export function weekOf(at: Date, timeZone: string): { weekStart: string; startsAt: Date } {
  const today = localDateOf(at, timeZone);
  const weekday = weekdayOfLocalDate(today); // 0 = Sunday
  const weekStart = addLocalDays(today, weekday === 0 ? -6 : 1 - weekday);
  return { weekStart, startsAt: zonedToUtc(weekStart, 0, timeZone) };
}

/**
 * Minutes of tutoring sessions plus submitted assessments inside [from, to). Optionally leaves
 * one assessment out (to compare before/after a submit).
 */
export async function studyMinutes(
  tx: Tx,
  studentId: string,
  from: Date,
  to: Date,
  excludeAssessmentId?: string,
): Promise<number> {
  const sessions = await tx
    .selectFrom('tutoring_sessions')
    .select(
      sql<string>`coalesce(sum(extract(epoch from (
        least(coalesce(ended_at, last_activity_at), ${to}::timestamptz)
        - greatest(started_at, ${from}::timestamptz))) / 60), 0)`.as('minutes'),
    )
    .where('student_id', '=', studentId)
    .where('started_at', '<', to)
    .where(sql<boolean>`coalesce(ended_at, last_activity_at) > ${from}::timestamptz`)
    .executeTakeFirst();
  let assessments = tx
    .selectFrom('assessments')
    .select(
      sql<string>`coalesce(sum(extract(epoch from (
        least(submitted_at, started_at + make_interval(mins => ${MAX_ASSESSMENT_MINUTES}), ${to}::timestamptz)
        - greatest(started_at, ${from}::timestamptz))) / 60), 0)`.as('minutes'),
    )
    .where('student_id', '=', studentId)
    .where('submitted_at', 'is not', null)
    .where('started_at', '<', to)
    .where('submitted_at', '>', from);
  if (excludeAssessmentId !== undefined) {
    assessments = assessments.where('id', '<>', excludeAssessmentId);
  }
  const a = await assessments.executeTakeFirst();
  const total = Math.max(0, Number(sessions?.minutes ?? 0)) + Math.max(0, Number(a?.minutes ?? 0));
  return Math.floor(total);
}

/** Local dates (family timezone) with any study activity since `since`. */
export async function activeDays(
  tx: Tx,
  studentId: string,
  timeZone: string,
  since: Date,
): Promise<Set<string>> {
  const rows = await sql<{ day: string }>`
    select distinct to_char(t at time zone ${timeZone}, 'YYYY-MM-DD') as day from (
      select started_at as t from tutoring_sessions where student_id = ${studentId} and started_at >= ${since}
      union all
      select last_activity_at from tutoring_sessions where student_id = ${studentId} and last_activity_at >= ${since}
      union all
      select answered_at from answers where student_id = ${studentId} and answered_at >= ${since}
    ) x`.execute(tx);
  return new Set(rows.rows.map((r) => r.day));
}

/** Consecutive active days ending today, or yesterday when today has no activity yet. */
export function streakDays(days: ReadonlySet<string>, today: string): number {
  let day = days.has(today) ? today : addLocalDays(today, -1);
  let n = 0;
  while (days.has(day)) {
    n += 1;
    day = addLocalDays(day, -1);
  }
  return n;
}
