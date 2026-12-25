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
import { PgBoss } from 'pg-boss';
import { loadEnv } from './env.ts';
import { registerMaterialJobs } from './jobs/register.ts';
import { handleSessionSummarize } from './jobs/session-summarize.ts';
import { pgBossJobQueue, QUEUES } from './lib/jobs.ts';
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
