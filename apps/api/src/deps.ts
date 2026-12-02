import type { Db } from '@tutoria/db';
import type { AuthDeps } from './lib/auth/middleware.ts';
import type { StudentTokenKeys } from './lib/auth/student-token.ts';
import type { SupabaseTokenConfig } from './lib/auth/supabase-token.ts';
import { InMemoryIdempotencyStore, type IdempotencyStore } from './lib/idempotency.ts';
import type { Logger } from './lib/logger.ts';
import { InMemoryRateLimiter, type RateLimiter } from './lib/rate-limit.ts';
import { findProfileByAuthUser, studentDeviceStatus } from './modules/auth/privileged/identity.ts';

/** Everything the `/v1` modules need. Built once in server.ts, or per test. */
export interface ApiDeps {
  db: Db;
  logger: Logger;
  auth: AuthDeps;
  rateLimiter: RateLimiter;
  idempotency: IdempotencyStore;
  now: () => Date;
}

export interface CreateApiDepsOptions {
  db: Db;
  logger: Logger;
  supabase: SupabaseTokenConfig;
  studentKeys: StudentTokenKeys;
  now?: () => Date;
  rateLimiter?: RateLimiter;
  idempotency?: IdempotencyStore;
}

export function createApiDeps(options: CreateApiDepsOptions): ApiDeps {
  const now = options.now ?? (() => new Date());
  const { db } = options;
  return {
    db,
    logger: options.logger,
    now,
    rateLimiter: options.rateLimiter ?? new InMemoryRateLimiter(() => now().getTime()),
    idempotency: options.idempotency ?? new InMemoryIdempotencyStore(() => now().getTime()),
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
