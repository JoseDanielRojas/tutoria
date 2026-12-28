// Plan generation [BE-PLN-01..05]: loads the planner inputs, calls the pure
// `generatePlan` from packages/engine and persists study_plans / study_tasks. Runs in the
// guardian's transaction (POST generate) or in the worker's service role (plan.generate job);
// every query filters by family_id.
import type { PlanWarning, StudyPlan } from '@tutoria/contracts';
import {
  DEFAULT_PLANNER_CONFIG,
  addLocalDays,
  allowedWindows,
  generatePlan,
  localDateOf,
  weekdayOfLocalDate,
  zonedToUtc,
  type MasteryStatus,
  type PlannedTask,
  type PlannerConfig,
  type PlannerExam,
  type PlannerObjective,
  type SchoolLevel,
} from '@tutoria/engine';
import { sql } from 'kysely';
import { z } from 'zod';
import { AppError } from '../../lib/errors.ts';
import { enqueueNotifications, guardianProfileIds } from '../notifications/effects.ts';
import { loadAvailability, loadFamilyClock, loadPlan, type Tx } from './repo.ts';

export type GenerateMode =
  /** Guardian request: always a new `proposed` plan (supersedes the active one). */
  | 'replace'
  /** Jobs (BE-PLN-05): new `proposed` plan unless one is approved; then add urgent tasks only. */
  | 'auto';

export interface GenerateResult {
  plan: StudyPlan;
  warnings: PlanWarning[];
  outcome: 'created' | 'urgent_added' | 'unchanged';
  added: number;
}

const SessionMinutes = z.number().int().min(5).max(120);
const TutorSettings = z
  .object({
    sessionMinutes: z
      .object({ primary: SessionMinutes, secondary: SessionMinutes, advanced: SessionMinutes })
      .partial()
      .optional(),
  })
  .catch({});
const StudentPrefs = z.object({ sessionMinutes: SessionMinutes.optional() }).catch({});

async function plannerConfig(tx: Tx): Promise<PlannerConfig> {
  const row = await tx
    .selectFrom('app_settings')
    .select('value')
    .where('key', '=', 'tutor')
    .executeTakeFirst();
  const minutes = TutorSettings.parse(row?.value ?? {}).sessionMinutes ?? {};
  return {
    ...DEFAULT_PLANNER_CONFIG,
    lessonMinutes: { ...DEFAULT_PLANNER_CONFIG.lessonMinutes, ...minutes },
  };
}

async function loadExams(
  tx: Tx,
  familyId: string,
  studentId: string,
  from: Date,
  to: Date,
): Promise<PlannerExam[]> {
  const exams = await tx
    .selectFrom('school_events as e')
    .innerJoin('school_event_students as s', (j) =>
      j.onRef('s.event_id', '=', 'e.id').on('s.student_id', '=', studentId),
    )
    .select([
      'e.id',
      'e.starts_at',
      'e.subject_id',
      sql<string[]>`array(select t.topic_id from school_event_topics t join topics tp
        on tp.id = t.topic_id where t.event_id = e.id and tp.student_id = ${studentId}
        order by t.topic_id)`.as('topic_ids'),
    ])
    .where('e.family_id', '=', familyId)
    .where('e.type', '=', 'exam')
    .where('e.status', '=', 'confirmed')
    .where('e.starts_at', '>=', from)
    .where('e.starts_at', '<', to)
    .orderBy('e.starts_at')
    .execute();
  const topics = await tx
    .selectFrom('topics')
    .select(['id', 'subject_id'])
    .where('family_id', '=', familyId)
    .where('student_id', '=', studentId)
    .orderBy('id')
    .execute();
  return exams.flatMap((e): PlannerExam[] => {
    // An exam without evaluated topics covers the student's topics of its subject.
    const topicIds =
      e.topic_ids.length > 0
        ? e.topic_ids
        : topics
            .filter((t) => e.subject_id !== null && t.subject_id === e.subject_id)
            .map((t) => t.id);
    return topicIds.length === 0
      ? []
      : [{ eventId: e.id, startsAt: e.starts_at.toISOString(), topicIds }];
  });
}

async function loadObjectives(
  tx: Tx,
  familyId: string,
  studentId: string,
): Promise<PlannerObjective[]> {
  const rows = await tx
    .selectFrom('learning_objectives as lo')
    .innerJoin('topics as t', 't.id', 'lo.topic_id')
    .leftJoin('mastery as m', (j) =>
      j.onRef('m.objective_id', '=', 'lo.id').on('m.student_id', '=', studentId),
    )
    .select(['lo.id', 'lo.topic_id', 'm.score', 'm.status', 'm.next_review_at'])
    .where('lo.family_id', '=', familyId)
    .where('t.student_id', '=', studentId)
    .orderBy('lo.id')
    .execute();
  return rows.map((r) => ({
    objectiveId: r.id,
    topicId: r.topic_id,
    score: r.score === null ? 0 : Number(r.score),
    status: (r.status ?? 'not_seen') satisfies MasteryStatus,
    nextReviewAt: r.next_review_at?.toISOString() ?? null,
  }));
}

/** Earliest start (≥ now) on the task's local date that avoids `busy`; null if none fits. */
function freeSlot(
  task: PlannedTask,
  busy: readonly [number, number][],
  ctx: {
    timezone: string;
    availability: Parameters<typeof allowedWindows>[1];
    quiet: Parameters<typeof allowedWindows>[2];
    now: Date;
  },
): string | null {
  const date = localDateOf(task.scheduledFor, ctx.timezone);
  const windows = allowedWindows(weekdayOfLocalDate(date), ctx.availability, ctx.quiet);
  const nowMs = ctx.now.getTime();
  for (const [ws, we] of windows) {
    for (let s = ws; s + task.durationMinutes <= we; s += 5) {
      const start = zonedToUtc(date, s, ctx.timezone).getTime();
      if (start < nowMs) continue;
      const end = start + task.durationMinutes * 60_000;
      if (busy.every(([bs, be]) => end <= bs || start >= be)) return new Date(start).toISOString();
    }
  }
  return null;
}

function taskValues(familyId: string, planId: string, studentId: string, t: PlannedTask) {
  return {
    family_id: familyId,
    plan_id: planId,
    student_id: studentId,
    kind: t.kind,
    topic_id: t.topicId,
    objective_id: t.objectiveId,
    event_id: t.eventId,
    scheduled_for: t.scheduledFor,
    duration_minutes: t.durationMinutes,
  };
}

/** Generates (or tops up) the plan of one student's week. */
export async function generateWeekPlan(
  tx: Tx,
  input: {
    familyId: string;
    studentId: string;
    weekStart: string;
    now: Date;
    mode: GenerateMode;
  },
): Promise<GenerateResult> {
  const { familyId, studentId, weekStart, now } = input;
  const student = await tx
    .selectFrom('students')
    .select(['level', 'preferences'])
    .where('family_id', '=', familyId)
    .where('id', '=', studentId)
    .executeTakeFirst();
  if (!student) throw new AppError('NOT_FOUND');
  const clock = await loadFamilyClock(tx, familyId);
  const tz = clock.timezone;
  const [availability, objectives, config, exams] = await Promise.all([
    loadAvailability(tx, familyId, studentId),
    loadObjectives(tx, familyId, studentId),
    plannerConfig(tx),
    loadExams(
      tx,
      familyId,
      studentId,
      zonedToUtc(weekStart, 0, tz),
      zonedToUtc(addLocalDays(weekStart, DEFAULT_PLANNER_CONFIG.examHorizonDays + 1), 0, tz),
    ),
  ]);
  const prefs = StudentPrefs.parse(student.preferences);
  const output = generatePlan(
    {
      level: student.level satisfies SchoolLevel,
      timezone: tz,
      weekStart,
      now: now.toISOString(),
      availability,
      quietHours: clock.quietHours,
      exams,
      objectives,
      ...(prefs.sessionMinutes === undefined
        ? {}
        : { preferences: { sessionMinutes: prefs.sessionMinutes } }),
    },
    config,
  );
  const warnings = output.warnings as PlanWarning[];

  const active = await tx
    .selectFrom('study_plans')
    .select(['id', 'status'])
    .where('family_id', '=', familyId)
    .where('student_id', '=', studentId)
    .where('week_start', '=', sql<Date>`${weekStart}::date`)
    .where('status', '<>', 'superseded')
    .forUpdate()
    .executeTakeFirst();

  if (input.mode === 'auto' && active?.status === 'approved') {
    // BE-PLN-05: keep the approved plan; add only exam tasks it does not cover yet.
    const existing = await tx
      .selectFrom('study_tasks')
      .select(['kind', 'event_id', 'scheduled_for', 'duration_minutes', 'status'])
      .where('family_id', '=', familyId)
      .where('plan_id', '=', active.id)
      .where('status', 'in', ['pending', 'done'])
      .execute();
    const busy: [number, number][] = existing.map((t) => [
      t.scheduled_for.getTime(),
      t.scheduled_for.getTime() + t.duration_minutes * 60_000,
    ]);
    const urgent: PlannedTask[] = [];
    for (const t of output.tasks) {
      if (t.eventId === null) continue;
      const date = localDateOf(t.scheduledFor, tz);
      const covered = existing.some(
        (e) =>
          e.event_id === t.eventId &&
          (t.kind === 'mock_exam'
            ? e.kind === 'mock_exam'
            : e.kind !== 'mock_exam' && localDateOf(e.scheduled_for, tz) === date),
      );
      if (covered) continue;
      const start = freeSlot(t, busy, {
        timezone: tz,
        availability,
        quiet: clock.quietHours,
        now,
      });
      if (start === null) continue;
      const placed = { ...t, scheduledFor: start };
      urgent.push(placed);
      busy.push([Date.parse(start), Date.parse(start) + t.durationMinutes * 60_000]);
    }
    if (urgent.length > 0) {
      await tx
        .insertInto('study_tasks')
        .values(urgent.map((t) => taskValues(familyId, active.id, studentId, t)))
        .execute();
      const today = localDateOf(now, tz);
      const recipients = [
        ...(await guardianProfileIds(tx, familyId)).map((profileId) => ({
          kind: 'guardian' as const,
          profileId,
        })),
        { kind: 'student' as const, studentId },
      ];
      await enqueueNotifications(
        tx,
        familyId,
        recipients.map((recipient) => ({
          recipient,
          type: 'plan_updated' as const,
          data: { screen: 'plan', studentId, planId: active.id, week: weekStart },
          dedupeKey: `plan_updated:${active.id}:${
            recipient.kind === 'guardian' ? recipient.profileId : recipient.studentId
          }:${today}`,
          scheduledFor: now,
        })),
      );
    }
    const plan = await loadPlan(tx, familyId, { planId: active.id });
    if (!plan) throw new AppError('INTERNAL');
    return {
      plan,
      warnings,
      outcome: urgent.length > 0 ? 'urgent_added' : 'unchanged',
      added: urgent.length,
    };
  }

  if (active) {
    await tx
      .updateTable('study_plans')
      .set({ status: 'superseded' })
      .where('family_id', '=', familyId)
      .where('id', '=', active.id)
      .execute();
  }
  const created = await tx
    .insertInto('study_plans')
    .values({
      family_id: familyId,
      student_id: studentId,
      week_start: weekStart,
      status: 'proposed',
      generated_at: now,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  if (active) {
    // History stays visible: finished, moved or past tasks move to the new plan.
    await tx
      .updateTable('study_tasks')
      .set({ plan_id: created.id })
      .where('family_id', '=', familyId)
      .where('plan_id', '=', active.id)
      .where((eb) => eb.or([eb('status', '<>', 'pending'), eb('scheduled_for', '<', now)]))
      .execute();
  }
  if (output.tasks.length > 0) {
    await tx
      .insertInto('study_tasks')
      .values(output.tasks.map((t) => taskValues(familyId, created.id, studentId, t)))
      .execute();
  }
  const plan = await loadPlan(tx, familyId, { planId: created.id });
  if (!plan) throw new AppError('INTERNAL');
  return { plan, warnings, outcome: 'created', added: output.tasks.length };
}
