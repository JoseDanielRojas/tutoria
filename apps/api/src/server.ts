// HTTP API entrypoint (specs/backend.md §1).
import { serve } from '@hono/node-server';
import { createAiClient, createSdkTransport } from '@tutoria/ai';
import { createDb, pingDb } from '@tutoria/db';
import { PgBoss } from 'pg-boss';
import { createApp } from './app.ts';
import { createApiDeps } from './deps.ts';
import { loadEnv } from './env.ts';
import { generateStudentKeys, studentKeysFromPem } from './lib/auth/student-token.ts';
import { remoteSupabaseKeys } from './lib/auth/supabase-token.ts';
import { ensureQueues, pgBossJobQueue, QUEUES } from './lib/jobs.ts';
import { createLogger, safeErrorFields } from './lib/logger.ts';
import { createShutdown } from './lib/shutdown.ts';
import { createSupabaseStorage, unconfiguredStorage } from './lib/storage.ts';
import { dbUsageRepository } from './modules/ai/privileged/usage-repo.ts';
import { secretBoxFromEnv } from './lib/secret-box.ts';

const env = loadEnv();
const logger = createLogger({ level: env.LOG_LEVEL });
const db = createDb({ connectionString: env.DATABASE_URL });

// BE-X-02: Supabase JWKS for guardians, Ed25519 key for student tokens.
const jwksUrl =
  env.SUPABASE_JWKS_URL ??
  (env.SUPABASE_URL ? `${env.SUPABASE_URL}/auth/v1/.well-known/jwks.json` : undefined);
if (jwksUrl === undefined) throw new Error('SUPABASE_JWKS_URL or SUPABASE_URL is required');
let studentKeys;
if (env.STUDENT_TOKEN_PRIVATE_KEY) {
  studentKeys = studentKeysFromPem(env.STUDENT_TOKEN_PRIVATE_KEY);
} else {
  // Production requires the key (env.ts); in development tokens die with the process.
  logger.warn('STUDENT_TOKEN_PRIVATE_KEY not set: using an ephemeral key');
  studentKeys = generateStudentKeys();
}

// Job sender only (§14): no supervision or cron here, the worker owns those.
const boss = new PgBoss({
  connectionString: env.DATABASE_URL,
  schema: 'pgboss',
  supervise: false,
  schedule: false,
});
boss.on('error', (err: unknown) => logger.error(safeErrorFields(err), 'pg-boss error'));
await boss.start();
await ensureQueues(boss);

// Private Storage for uploads and material pages (BE-ING-01).
const storage =
  env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
    ? createSupabaseStorage({
        url: env.SUPABASE_URL,
        serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
      })
    : unconfiguredStorage;
if (storage === unconfiguredStorage) logger.warn('Supabase Storage not configured');

// BE-AI-02: every AI call goes through packages/ai (budget, retries, ai_usage).
const ai = createAiClient({
  transport: createSdkTransport(env.ANTHROPIC_API_KEY ? { apiKey: env.ANTHROPIC_API_KEY } : {}),
  usage: dbUsageRepository(db, 'tutor'),
  logger,
});

const secrets = secretBoxFromEnv(env.TOKEN_ENCRYPTION_KEY);
if (secrets.ephemeral) logger.warn('TOKEN_ENCRYPTION_KEY not set: using an ephemeral key');

const api = createApiDeps({
  db,
  logger,
  ai,
  studentKeys,
  storage,
  jobs: pgBossJobQueue(boss),
  openapi: env.NODE_ENV !== 'production',
  secrets: secrets.box,
  supabase: {
    getKey: remoteSupabaseKeys(jwksUrl),
    ...(env.SUPABASE_URL ? { issuer: `${env.SUPABASE_URL}/auth/v1` } : {}),
  },
});

const app = createApp({
  logger,
  api,
  trustForwardedFor: env.TRUST_X_FORWARDED_FOR,
  corsAllowedOrigins: env.CORS_ALLOWED_ORIGINS,
  readinessChecks: {
    db: () => pingDb(db),
    // BE-X-10: the queues the API sends to exist (ensureQueues above).
    queue: async () => {
      if ((await boss.getQueue(QUEUES.exportStudent)) === null) throw new Error('queue missing');
    },
  },
});

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  logger.info({ port: info.port }, 'api listening');
});

// Stop the pg-boss sender before closing the pool (both share the deadline in createShutdown).
const resources = {
  destroy: async (): Promise<void> => {
    await boss.stop({ graceful: true, timeout: 5_000 });
    await db.destroy();
  },
};
const shutdown = createShutdown({ server, db: resources, logger });

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
