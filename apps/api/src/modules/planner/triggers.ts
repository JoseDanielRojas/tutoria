// BE-PLN-05 triggers: other modules call these after a new/moved exam event or a mastery status
// change to `needs_reinforcement` (engine effect `mastery_needs_reinforcement`).
import type { JobQueue, PlanGenerateJob } from '../../lib/jobs.ts';

/** Enqueues `plan.generate` for the current week of each student (one queued job per student). */
export async function requestPlanRegeneration(
  jobs: JobQueue,
  input: {
    familyId: string;
    studentIds: readonly string[];
    reason: PlanGenerateJob['reason'];
  },
): Promise<void> {
  for (const studentId of new Set(input.studentIds)) {
    await jobs.send(
      'plan.generate',
      { familyId: input.familyId, studentId, reason: input.reason },
      { singletonKey: `plan:${studentId}` },
    );
  }
}
