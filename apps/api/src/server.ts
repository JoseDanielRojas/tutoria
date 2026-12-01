// HTTP API entrypoint (specs/backend.md §1).
import { serve } from '@hono/node-server';
import { createDb, pingDb } from '@tutoria/db';
import { createApp } from './app.ts';
import { loadEnv } from './env.ts';
import { createLogger } from './lib/logger.ts';
import { createShutdown } from './lib/shutdown.ts';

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

const shutdown = createShutdown({ server, db, logger });

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
