// pg-boss wiring for the material jobs (§14). Handlers get one job at a time.
import type { PgBoss } from 'pg-boss';
import { ensureQueues, QUEUE_OPTIONS, QUEUES, scheduleCron } from '../lib/jobs.ts';
import type { JobDeps } from './common.ts';
import { runMaterialEmbed } from './material-embed.ts';
import { runMaterialExtract } from './material-extract.ts';
import { runMaterialSweep } from './material-sweep.ts';

export async function registerMaterialJobs(boss: PgBoss, deps: JobDeps): Promise<void> {
  await ensureQueues(boss);
  const attemptOf = (
    job: { retryCount: number; signal: AbortSignal },
    queue: keyof typeof QUEUE_OPTIONS,
  ) => ({
    retryCount: job.retryCount,
    retryLimit: QUEUE_OPTIONS[queue].retryLimit ?? 0,
    signal: job.signal,
  });

  await boss.work<unknown>(QUEUES.materialExtract, async ([job]) => {
    if (job) await runMaterialExtract(deps, job.data, attemptOf(job, QUEUES.materialExtract));
  });
  await boss.work<unknown>(QUEUES.materialEmbed, async ([job]) => {
    if (job) await runMaterialEmbed(deps, job.data, attemptOf(job, QUEUES.materialEmbed));
  });
  await boss.work<unknown>(QUEUES.materialSweep, async () => {
    await runMaterialSweep(deps);
  });
  await scheduleCron(boss, QUEUES.materialSweep, '*/5 * * * *');
}
