// Background worker entrypoint: pg-boss queues + cron (specs/backend.md §14).
// No jobs are registered yet; each queue lands with its feature (src/jobs/<queue>.ts).
// Workers may use the service role via `@tutoria/db/service` and must filter by family_id (DB-04).
import { PgBoss } from 'pg-boss';
import { loadEnv } from './env.ts';
import { createLogger, safeErrorFields } from './lib/logger.ts';

const env = loadEnv();
const logger = createLogger({ level: env.LOG_LEVEL, base: { service: 'tutoria-worker' } });

const boss = new PgBoss({ connectionString: env.DATABASE_URL, schema: 'pgboss' });
boss.on('error', (err: unknown) => logger.error(safeErrorFields(err), 'pg-boss error'));

await boss.start();
logger.info('worker started (no jobs registered)');

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'worker shutting down');
  boss.stop({ graceful: true, timeout: 30_000 }).then(
    () => process.exit(0),
    (err: unknown) => {
      logger.error(safeErrorFields(err), 'worker stop failed');
      process.exit(1);
    },
  );
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
