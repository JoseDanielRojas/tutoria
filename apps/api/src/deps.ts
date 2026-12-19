import type { AiClient, AiUsageRepository } from '@tutoria/ai';
import type { Db } from '@tutoria/db';
import type { AuthDeps } from './lib/auth/middleware.ts';
import type { StudentTokenKeys } from './lib/auth/student-token.ts';
import type { SupabaseTokenConfig } from './lib/auth/supabase-token.ts';
import type { IdempotencyStore } from './lib/idempotency.ts';
import type { JobQueue } from './lib/jobs.ts';
import type { Logger } from './lib/logger.ts';
import type { RateLimiter } from './lib/rate-limit.ts';
import { unconfiguredStorage, type ObjectStorage } from './lib/storage.ts';
import { dbUsageRepository } from './modules/ai/privileged/usage-repo.ts';
import { secretBoxFromEnv, type SecretBox } from './lib/secret-box.ts';
import type { UploadReader } from './lib/uploads.ts';
import { findProfileByAuthUser, studentDeviceStatus } from './modules/auth/privileged/identity.ts';
import { PgIdempotencyStore, PgRateLimiter } from './modules/limits/privileged/pg-limits.ts';
import type { TutorPhotoResolver } from './modules/tutoring/photos.ts';
import { uploadsPhotoResolver } from './modules/uploads/privileged/answer-photos.ts';
import { uploadsReader } from './modules/uploads/privileged/calendar-imports.ts';

/** Everything the `/v1` modules need. Built once in server.ts, or per test. */
export interface ApiDeps {
  db: Db;
  logger: Logger;
  auth: AuthDeps;
  rateLimiter: RateLimiter;
  idempotency: IdempotencyStore;
  /** Serve `GET /v1/openapi.json` (BE-X-01: development only). */
  openapi: boolean;
  now: () => Date;
  /** Private file storage (BE-ING-01). */
  storage: ObjectStorage;
  /** pg-boss sender (§14). */
  jobs: JobQueue;
  /** Family AI budget state for request-time gates (BE-AI-04). */
  aiUsage: AiUsageRepository;
  /** packages/ai client: every AI call goes through it (budget, retries, ai_usage). */
  ai: AiClient;
  /** Signed URLs for photo answers (§6.1 `photo` input). */
  photos: TutorPhotoResolver;
  /** TOKEN_ENCRYPTION_KEY box for `integration_secrets` (DB-34). */
  secrets: SecretBox;
  /** Uploaded files read by the server (calendar imports, BE-CAL-04). */
  uploads: UploadReader;
}

export interface CreateApiDepsOptions {
  db: Db;
  logger: Logger;
  supabase: SupabaseTokenConfig;
  studentKeys: StudentTokenKeys;
  now?: () => Date;
  rateLimiter?: RateLimiter;
  idempotency?: IdempotencyStore;
  storage?: ObjectStorage;
  openapi?: boolean;
  jobs?: JobQueue;
  aiUsage?: AiUsageRepository;
  ai: AiClient;
  photos?: TutorPhotoResolver;
  secrets?: SecretBox;
  uploads?: UploadReader;
}

/** Used when no queue is wired: sends fail and the `material.sweep` job re-enqueues later. */
const noQueue: JobQueue = {
  send: () => Promise.reject(new Error('job queue not configured')),
};

export function createApiDeps(options: CreateApiDepsOptions): ApiDeps {
  const now = options.now ?? (() => new Date());
  const { db } = options;
  const storage = options.storage ?? unconfiguredStorage;
  return {
    db,
    logger: options.logger,
    now,
    // Shared by every API machine and kept across restarts (BE-X-07, BE-X-08, DB-23).
    rateLimiter: options.rateLimiter ?? new PgRateLimiter(db, () => now().getTime()),
    idempotency: options.idempotency ?? new PgIdempotencyStore(db, () => now().getTime()),
    storage,
    openapi: options.openapi ?? false,
    jobs: options.jobs ?? noQueue,
    aiUsage: options.aiUsage ?? dbUsageRepository(db, 'ingest'),
    ai: options.ai,
    photos: options.photos ?? uploadsPhotoResolver(db, storage, 'tutor'),
    secrets: options.secrets ?? secretBoxFromEnv(undefined).box,
    uploads: options.uploads ?? uploadsReader(db, storage),
    auth: {
      supabase: options.supabase,
      studentKeys: options.studentKeys,
      now,
      identity: {
        findProfile: (authUserId) => findProfileByAuthUser(db, authUserId),
        studentDeviceStatus: (input) => studentDeviceStatus(db, input),
      },
    },
  };
}
