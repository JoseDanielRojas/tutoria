// `plan.generate` and `plan.nightly` [BE-PLN-05] (specs/backend.md §14: nightly 02:00 family TZ,
// and on exam / mastery changes). Service role, filtered by family_id (DB-04). Idempotent: a
// rerun supersedes the proposed plan with an equivalent one, or adds nothing to an approved one.
import { withServiceRole } from '@tutoria/db/service';
import { AppError } from '../lib/errors.ts';
import { PlanGenerateJob } from '../lib/jobs.ts';
import { generateWeekPlan, type GenerateResult } from '../modules/planner/generate.ts';
import { loadFamilyClock, resolveWeek } from '../modules/planner/repo.ts';
import { requestPlanRegeneration } from '../modules/planner/triggers.ts';
import type { WorkerDeps } from './deps.ts';
import { familiesAtLocalHour } from './schedule.ts';

/** BE-PLN-05 nightly regeneration hour (family timezone). */
export const PLAN_NIGHTLY_HOUR = 2;

export async function runPlanGenerate(
  deps: WorkerDeps,
  raw: unknown,
): Promise<GenerateResult['outcome'] | 'skipped'> {
  const job = PlanGenerateJob.parse(raw);
  const now = deps.now();
  try {
    const result = await withServiceRole(
      deps.db,
      { actor: 'worker', familyId: job.familyId, reason: 'plan.generate' },
      async (tx) => {
        const { timezone } = await loadFamilyClock(tx, job.familyId);
        return generateWeekPlan(tx, {
          familyId: job.familyId,
          studentId: job.studentId,
          weekStart: resolveWeek(job.week, now, timezone),
          now,
          mode: 'auto',
        });
      },
    );
    deps.logger.info(
      {
        familyId: job.familyId,
        studentId: job.studentId,
        planId: result.plan.id,
        reason: job.reason,
        outcome: result.outcome,
        added: result.added,
      },
      'plan job done',
    );
    return result.outcome;
  } catch (err) {
    // The student was deleted after the job was queued.
    if (err instanceof AppError && err.code === 'NOT_FOUND') return 'skipped';
    throw err;
  }
}

/** Cron (hourly): queue the nightly regeneration for families where it is 02:00 now. */
export async function runPlanNightly(deps: WorkerDeps): Promise<number> {
  const families = await familiesAtLocalHour(deps, PLAN_NIGHTLY_HOUR, 'plan.nightly');
  let queued = 0;
  for (const f of families) {
    const students = await withServiceRole(
      deps.db,
      { actor: 'worker', familyId: f.id, reason: 'plan.nightly' },
      (tx) => tx.selectFrom('students').select('id').where('family_id', '=', f.id).execute(),
    );
    await requestPlanRegeneration(deps.jobs, {
      familyId: f.id,
      studentIds: students.map((s) => s.id),
      reason: 'nightly',
    });
    queued += students.length;
  }
  return queued;
}
