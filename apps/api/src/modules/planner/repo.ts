// Study plans and tasks persistence [BE-PLN-01] [BE-PLN-06]. Every query filters by family_id
// so the functions run under user claims (RLS) and in the worker's service role (DB-04).
import type { StudyPlan, StudyTask } from '@tutoria/contracts';
import type { DB } from '@tutoria/db';
import {
  addLocalDays,
  localDateOf,
  weekdayOfLocalDate,
  type AvailabilitySlot,
} from '@tutoria/engine';
import { sql, type Transaction } from 'kysely';

export type Tx = Transaction<DB>;

const hhmm = (t: string): string => t.slice(0, 5);

/** Monday (local date) of the week containing `date` (BE-X-09: family timezone). */
export function weekStartOf(date: string): string {
  return addLocalDays(date, -((weekdayOfLocalDate(date) + 6) % 7));
}

/** Monday of `week` (any date of it) or of the current week in the timezone. */
export function resolveWeek(week: string | undefined, now: Date, timezone: string): string {
  return weekStartOf(week ?? localDateOf(now, timezone));
}

export interface TaskRow {
  id: string;
  plan_id: string;
  student_id: string;
  kind: StudyTask['kind'];
  topic_id: string | null;
  objective_id: string | null;
  event_id: string | null;
  scheduled_for: Date;
  duration_minutes: number;
  status: StudyTask['status'];
  session_id: string | null;
  assessment_id: string | null;
  completed_at: Date | null;
}

export const TASK_COLUMNS = [
  'id',
  'plan_id',
  'student_id',
  'kind',
  'topic_id',
  'objective_id',
  'event_id',
  'scheduled_for',
  'duration_minutes',
  'status',
  'session_id',
  'assessment_id',
  'completed_at',
] as const;

export function toTask(r: TaskRow): StudyTask {
  return {
    id: r.id,
    planId: r.plan_id,
    studentId: r.student_id,
    kind: r.kind,
    topicId: r.topic_id,
    objectiveId: r.objective_id,
    eventId: r.event_id,
    scheduledFor: r.scheduled_for.toISOString(),
    durationMinutes: r.duration_minutes,
    status: r.status,
    sessionId: r.session_id,
    assessmentId: r.assessment_id,
    completedAt: r.completed_at?.toISOString() ?? null,
  };
}

/** A plan with its tasks, or null. */
export async function loadPlan(
  tx: Tx,
  familyId: string,
  where: { planId: string } | { studentId: string; weekStart: string },
): Promise<StudyPlan | null> {
  let q = tx
    .selectFrom('study_plans')
    .select([
      'id',
      'student_id',
      sql<string>`to_char(week_start, 'YYYY-MM-DD')`.as('week_start'),
      'status',
      'generated_at',
      'approved_at',
    ])
    .where('family_id', '=', familyId);
  q =
    'planId' in where
      ? q.where('id', '=', where.planId)
      : q
          .where('student_id', '=', where.studentId)
          .where('week_start', '=', sql<Date>`${where.weekStart}::date`)
          .where('status', '<>', 'superseded');
  const plan = await q.executeTakeFirst();
  if (!plan) return null;
  const tasks = await tx
    .selectFrom('study_tasks')
    .select([...TASK_COLUMNS])
    .where('family_id', '=', familyId)
    .where('plan_id', '=', plan.id)
    .orderBy('scheduled_for')
    .orderBy('id')
    .execute();
  return {
    id: plan.id,
    studentId: plan.student_id,
    weekStart: plan.week_start,
    status: plan.status,
    generatedAt: plan.generated_at.toISOString(),
    approvedAt: plan.approved_at?.toISOString() ?? null,
    tasks: tasks.map(toTask),
  };
}

export async function loadAvailability(
  tx: Tx,
  familyId: string,
  studentId: string,
): Promise<AvailabilitySlot[]> {
  const rows = await tx
    .selectFrom('study_availability')
    .select(['weekday', 'start_time', 'end_time'])
    .where('family_id', '=', familyId)
    .where('student_id', '=', studentId)
    .orderBy('weekday')
    .orderBy('start_time')
    .execute();
  return rows.map((r) => ({
    weekday: r.weekday,
    startTime: hhmm(r.start_time),
    endTime: hhmm(r.end_time),
  }));
}

export async function loadFamilyClock(
  tx: Tx,
  familyId: string,
): Promise<{ timezone: string; quietHours: { start: string; end: string } }> {
  const f = await tx
    .selectFrom('families')
    .select(['timezone', 'quiet_hours_start', 'quiet_hours_end'])
    .where('id', '=', familyId)
    .executeTakeFirstOrThrow();
  return {
    timezone: f.timezone,
    quietHours: { start: hhmm(f.quiet_hours_start), end: hhmm(f.quiet_hours_end) },
  };
}
