// Background worker entrypoint: pg-boss queues + cron (specs/backend.md §14).
// Each queue lands with its feature (src/jobs/<queue>.ts) and is registered here.
// Workers may use the service role via `@tutoria/db/service` and must filter by family_id (DB-04).
import {
  createAiClient,
  createEmbedder,
  createSdkTransport,
  createVoyageTransport,
} from '@tutoria/ai';
import { createDb } from '@tutoria/db';
import { PgBoss, type Job } from 'pg-boss';
import { z } from 'zod';
import { loadEnv } from './env.ts';
import { handleDeleteFamily } from './jobs/delete-family.ts';
import { handleDeleteStudent } from './jobs/delete-student.ts';
import { DataRequestJob, FamilyJob, type JobDeps } from './jobs/deps.ts';
import { handleExportStudent } from './jobs/export-student.ts';
import { handleRetentionPurge } from './jobs/retention-purge.ts';
import { registerMaterialJobs } from './jobs/register.ts';
import { handleSessionSummarize } from './jobs/session-summarize.ts';
import { handleUsageBudgetCheck } from './jobs/usage-budget-check.ts';
import { pgBossJobQueue, QUEUES, type QueueName } from './lib/jobs.ts';
import { createLogger, safeErrorFields } from './lib/logger.ts';
import { createSupabaseStorage, unconfiguredStorage } from './lib/storage.ts';
import { dbUsageRepository } from './modules/ai/privileged/usage-repo.ts';

const env = loadEnv();
const logger = createLogger({ level: env.LOG_LEVEL, base: { service: 'tutoria-worker' } });
const db = createDb({ connectionString: env.DATABASE_URL });

const boss = new PgBoss({ connectionString: env.DATABASE_URL, schema: 'pgboss' });
boss.on('error', (err: unknown) => logger.error(safeErrorFields(err), 'pg-boss error'));

// All AI goes through packages/ai: budget, retries and ai_usage metering (BE-AI-02).
const usage = dbUsageRepository(db, 'worker');
const ai = createAiClient({
  transport: createSdkTransport(env.ANTHROPIC_API_KEY ? { apiKey: env.ANTHROPIC_API_KEY } : {}),
  usage,
  logger,
});
const embedder = createEmbedder({
  transport: createVoyageTransport({ apiKey: env.VOYAGE_API_KEY ?? '' }),
  usage,
  logger,
});
const storage =
  env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
    ? createSupabaseStorage({
        url: env.SUPABASE_URL,
        serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
      })
    : unconfiguredStorage;
if (storage === unconfiguredStorage) logger.warn('Supabase Storage not configured');

await boss.start();
await registerMaterialJobs(boss, {
  db,
  logger,
  storage,
  ai,
  embedder,
  jobs: pgBossJobQueue(boss),
  now: () => new Date(),
});

// BE-AI-05 session summaries (queue created by registerMaterialJobs → ensureQueues).
// Job data carries ids only.
await boss.work(QUEUES.sessionSummarize, async (jobs) => {
  for (const job of jobs) {
    await handleSessionSummarize({ db, ai, logger }, job.data);
  }
});

/** Registers a handler that validates the payload (ids only) before running. */
async function work<S extends z.ZodType>(
  queue: QueueName,
  schema: S,
  handler: (data: z.output<S>) => Promise<unknown>,
): Promise<void> {
  await boss.work(queue, { batchSize: 1 }, async (jobs: Job<unknown>[]) => {
    for (const job of jobs) {
      const parsed = schema.safeParse(job.data);
      if (!parsed.success) {
        logger.error({ queue, jobId: job.id }, 'invalid job payload');
        continue; // never retry a malformed payload
      }
      await handler(parsed.data);
    }
  });
}

const Empty = z.object({});
const privacyDeps: JobDeps = { db, storage, logger, now: () => new Date() };

// BE-PRV-01..04, DB-30: data requests and retention.
await work(QUEUES.exportStudent, DataRequestJob, (d) => handleExportStudent(privacyDeps, d));
await work(QUEUES.deleteStudent, DataRequestJob, (d) => handleDeleteStudent(privacyDeps, d));
await work(QUEUES.deleteFamily, FamilyJob, (d) => handleDeleteFamily(privacyDeps, d));
await work(QUEUES.retentionPurge, Empty, () => handleRetentionPurge(privacyDeps));
await work(QUEUES.usageBudgetCheck, Empty, () => handleUsageBudgetCheck(privacyDeps));

// Cron (UTC unless tz given). retention.purge daily [DB-30]; usage.budget_check hourly [BE-AI-04].
await boss.schedule(QUEUES.retentionPurge, '30 3 * * *', {}, { tz: 'America/Costa_Rica' });
await boss.schedule(QUEUES.usageBudgetCheck, '5 * * * *', {});

logger.info({ queues: Object.values(QUEUES) }, 'worker started');

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'worker shutting down');
  boss
    .stop({ graceful: true, timeout: 30_000 })
    .then(() => db.destroy())
    .then(
      () => process.exit(0),
      (err: unknown) => {
        logger.error(safeErrorFields(err), 'worker stop failed');
        process.exit(1);
      },
    );
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
