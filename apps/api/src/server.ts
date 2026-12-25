// HTTP API entrypoint (specs/backend.md §1).
import { serve } from '@hono/node-server';
import { createDb, pingDb } from '@tutoria/db';
import { createApp } from './app.ts';
import { createApiDeps } from './deps.ts';
import { loadEnv } from './env.ts';
import { generateStudentKeys, studentKeysFromPem } from './lib/auth/student-token.ts';
import { remoteSupabaseKeys } from './lib/auth/supabase-token.ts';
import { createLogger } from './lib/logger.ts';
import { createShutdown } from './lib/shutdown.ts';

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

const api = createApiDeps({
  db,
  logger,
  studentKeys,
  supabase: {
    getKey: remoteSupabaseKeys(jwksUrl),
    ...(env.SUPABASE_URL ? { issuer: `${env.SUPABASE_URL}/auth/v1` } : {}),
  },
});

const app = createApp({
  logger,
  api,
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
