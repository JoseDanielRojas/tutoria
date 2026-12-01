// HTTP API entrypoint (specs/backend.md §1).
import { serve } from '@hono/node-server';
import { createDb, pingDb } from '@tutoria/db';
import { createApp } from './app.ts';
import { loadEnv } from './env.ts';
import { createLogger, safeErrorFields } from './lib/logger.ts';

const env = loadEnv();
const logger = createLogger({ level: env.LOG_LEVEL });
const db = createDb({ connectionString: env.DATABASE_URL });

const app = createApp({
  logger,
  readinessChecks: {
    db: () => pingDb(db),
    // TODO(BE-X-10): queue check once pg-boss jobs are registered.
  },
});

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  logger.info({ port: info.port }, 'api listening');
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'api shutting down');
  server.close(() => {
    db.destroy().then(
      () => process.exit(0),
      (err: unknown) => {
        logger.error(safeErrorFields(err), 'db close failed');
        process.exit(1);
      },
    );
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
