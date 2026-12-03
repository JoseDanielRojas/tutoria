// Planner endpoints [BE-PLN-01] [BE-PLN-04] [BE-PLN-06] (specs/backend.md §4 Plan).
import type {
  AvailabilitySlot,
  GeneratePlanResponse,
  StudyPlan,
  StudyTask,
  UpdateStudyTaskRequest,
} from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import { canTransitionTask, moveTask } from '@tutoria/engine';
import type { ApiDeps } from '../../deps.ts';
import type { AuthContext, GuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { assertStudentAccess } from '../students/access.ts';
import { requireStudentConsents } from '../consents/service.ts';
import { generateWeekPlan } from './generate.ts';
import {
  TASK_COLUMNS,
  loadAvailability,
  loadFamilyClock,
  loadPlan,
  resolveWeek,
  toTask,
} from './repo.ts';

/** `GET /v1/students/:id/plan?week=` (G,S). */
export async function getPlan(
  api: ApiDeps,
  auth: AuthContext,
  studentId: string,
  week: string | undefined,
): Promise<StudyPlan | null> {
  const { familyId, claims } = await assertStudentAccess(api, auth, studentId);
  return withUserContext(api.db, claims, async (tx) => {
    const { timezone } = await loadFamilyClock(tx, familyId);
    const weekStart = resolveWeek(week, api.now(), timezone);
    return loadPlan(tx, familyId, { studentId, weekStart });
  });
}

/** `POST /v1/students/:id/plan/generate` (G): a new `proposed` plan for the week. */
export async function generatePlanFor(
  api: ApiDeps,
  auth: GuardianAuth,
  studentId: string,
  week: string | undefined,
): Promise<GeneratePlanResponse> {
  const { familyId } = await assertStudentAccess(api, auth, studentId);
  const result = await withUserContext(api.db, auth.claims, async (tx) => {
    const { timezone } = await loadFamilyClock(tx, familyId);
    const weekStart = resolveWeek(week, api.now(), timezone);
    return generateWeekPlan(tx, {
      familyId,
      studentId,
      weekStart,
      now: api.now(),
      mode: 'replace',
    });
  });
  api.logger.info(
    { familyId, studentId, planId: result.plan.id, tasks: result.added },
    'plan generated',
  );
  return { plan: result.plan, warnings: result.warnings };
}

/** `POST /v1/plans/:id/approve` (G) [BE-PLN-06]. */
export async function approvePlan(
  api: ApiDeps,
  auth: GuardianAuth,
  planId: string,
): Promise<StudyPlan> {
  return withUserContext(api.db, auth.claims, async (tx) => {
    const plan = await loadPlan(tx, auth.familyId, { planId });
    if (!plan) throw new AppError('NOT_FOUND');
    await requireStudentConsents(api, auth.familyId, plan.studentId, ['minor_profile']);
    if (plan.status !== 'proposed') {
      throw new AppError('CONFLICT', undefined, 'Plan is not proposed', {
        reason: plan.status === 'approved' ? 'already_approved' : 'superseded',
      });
    }
    await tx
      .updateTable('study_plans')
      .set({ status: 'approved', approved_by: auth.profileId, approved_at: api.now() })
      .where('family_id', '=', auth.familyId)
      .where('id', '=', planId)
      .execute();
    const approved = await loadPlan(tx, auth.familyId, { planId });
    if (!approved) throw new AppError('INTERNAL');
    return approved;
  });
}

/** `PATCH /v1/study-tasks/:id` (G,S) [BE-PLN-06]: done, skip, or move (new row, old `moved`). */
export async function updateStudyTask(
  api: ApiDeps,
  auth: AuthContext,
  taskId: string,
  body: UpdateStudyTaskRequest,
): Promise<{ task: StudyTask; replacement: StudyTask | null }> {
  if (auth.kind !== 'guardian' && auth.kind !== 'student') throw new AppError('FORBIDDEN');
  const familyId = auth.familyId;
  const now = api.now();
  const found = await withUserContext(api.db, auth.claims, (tx) =>
    tx
      .selectFrom('study_tasks as t')
      .innerJoin('study_plans as p', 'p.id', 't.plan_id')
      .select(TASK_COLUMNS.map((c) => `t.${c}` as const))
      .select('p.status as plan_status')
      .where('t.family_id', '=', familyId)
      .where('t.id', '=', taskId)
      .executeTakeFirst(),
  );
  if (!found) throw new AppError('NOT_FOUND');
  await requireStudentConsents(api, familyId, found.student_id, ['minor_profile']);
  if (found.plan_status === 'superseded') {
    throw new AppError('CONFLICT', undefined, 'Plan superseded', { reason: 'plan_superseded' });
  }

  return withUserContext(api.db, auth.claims, async (tx) => {
    if (body.action === 'done' || body.action === 'skip') {
      const to = body.action === 'done' ? 'done' : 'skipped';
      if (!canTransitionTask(found.status, to)) {
        throw new AppError('CONFLICT', undefined, 'Task is not pending', { reason: 'not_pending' });
      }
      const row = await tx
        .updateTable('study_tasks')
        .set({ status: to, completed_at: to === 'done' ? now : null })
        .where('family_id', '=', familyId)
        .where('id', '=', taskId)
        .where('status', '=', 'pending')
        .returning([...TASK_COLUMNS])
        .executeTakeFirst();
      if (!row)
        throw new AppError('CONFLICT', undefined, 'Task changed', { reason: 'not_pending' });
      return { task: toTask(row), replacement: null };
    }

    const { timezone, quietHours } = await loadFamilyClock(tx, familyId);
    const availability = await loadAvailability(tx, familyId, found.student_id);
    if (Date.parse(body.scheduledFor) < now.getTime()) {
      throw new AppError('VALIDATION', undefined, 'Slot in the past', [
        { path: ['scheduledFor'], code: 'slot_in_past' },
      ]);
    }
    const moved = moveTask(
      {
        status: found.status,
        scheduledFor: found.scheduled_for.toISOString(),
        durationMinutes: found.duration_minutes,
      },
      body.scheduledFor,
      { timezone, availability, quietHours },
    );
    if (!moved.ok) {
      if (moved.reason === 'NOT_PENDING') {
        throw new AppError('CONFLICT', undefined, 'Task is not pending', { reason: 'not_pending' });
      }
      throw new AppError('VALIDATION', undefined, 'Slot not allowed', [
        { path: ['scheduledFor'], code: 'slot_not_allowed' },
      ]);
    }
    const old = await tx
      .updateTable('study_tasks')
      .set({ status: 'moved' })
      .where('family_id', '=', familyId)
      .where('id', '=', taskId)
      .where('status', '=', 'pending')
      .returning([...TASK_COLUMNS])
      .executeTakeFirst();
    if (!old) throw new AppError('CONFLICT', undefined, 'Task changed', { reason: 'not_pending' });
    const replacement = await tx
      .insertInto('study_tasks')
      .values({
        family_id: familyId,
        plan_id: found.plan_id,
        student_id: found.student_id,
        kind: found.kind,
        topic_id: found.topic_id,
        objective_id: found.objective_id,
        event_id: found.event_id,
        scheduled_for: moved.replacement.scheduledFor,
        duration_minutes: found.duration_minutes,
      })
      .returning([...TASK_COLUMNS])
      .executeTakeFirstOrThrow();
    return { task: toTask(old), replacement: toTask(replacement) };
  });
}

/** `GET /v1/students/:id/availability` (G,S). */
export async function getAvailability(
  api: ApiDeps,
  auth: AuthContext,
  studentId: string,
): Promise<AvailabilitySlot[]> {
  const { familyId, claims } = await assertStudentAccess(api, auth, studentId);
  return withUserContext(api.db, claims, (tx) => loadAvailability(tx, familyId, studentId));
}

/** `PUT /v1/students/:id/availability` (G) [BE-PLN-04]: replaces the student's study slots. */
export async function putAvailability(
  api: ApiDeps,
  auth: GuardianAuth,
  studentId: string,
  slots: readonly AvailabilitySlot[],
): Promise<AvailabilitySlot[]> {
  const { familyId } = await assertStudentAccess(api, auth, studentId);
  for (const day of [0, 1, 2, 3, 4, 5, 6]) {
    const sorted = slots
      .filter((s) => s.weekday === day)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const cur = sorted[i];
      if (prev && cur && cur.startTime < prev.endTime) {
        throw new AppError('VALIDATION', undefined, 'Overlapping slots', [
          { path: ['slots'], code: 'overlapping_slots' },
        ]);
      }
    }
  }
  return withUserContext(api.db, auth.claims, async (tx) => {
    await tx
      .deleteFrom('study_availability')
      .where('family_id', '=', familyId)
      .where('student_id', '=', studentId)
      .execute();
    if (slots.length > 0) {
      await tx
        .insertInto('study_availability')
        .values(
          slots.map((s) => ({
            family_id: familyId,
            student_id: studentId,
            weekday: s.weekday,
            start_time: s.startTime,
            end_time: s.endTime,
          })),
        )
        .execute();
    }
    return loadAvailability(tx, familyId, studentId);
  });
}
