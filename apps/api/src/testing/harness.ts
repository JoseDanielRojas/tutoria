// Integration-test harness: real Postgres (TEST_DATABASE_URL), local JWKS, ephemeral student key.
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { createAiClient, type AiClient, type ClaudeTransport } from '@tutoria/ai';
import { noSleep } from '@tutoria/ai/testing';
import { createDb, type Db } from '@tutoria/db';
import { sql } from 'kysely';
import { createApp } from '../app.ts';
import { createApiDeps, type ApiDeps, type CreateApiDepsOptions } from '../deps.ts';
import { generateStudentKeys } from '../lib/auth/student-token.ts';
import { InMemoryJobQueue } from '../lib/jobs.ts';
import type { RateLimiter } from '../lib/rate-limit.ts';
import { InMemoryObjectStorage } from '../lib/storage.ts';
import { dbUsageRepository } from '../modules/ai/privileged/usage-repo.ts';
import type { TutorPhotoResolver } from '../modules/tutoring/photos.ts';
import { createLogger } from '../lib/logger.ts';
import { FakeTutoriaAi } from './assessment-ai.ts';
import { createTestSupabase, type GuardianTokenOptions, type TestSupabase } from './auth.ts';

export const TEST_DATABASE_URL = process.env['TEST_DATABASE_URL'];

/** Never limits: integration tests exercise endpoints, the limiter has unit tests. */
const noLimit: RateLimiter = {
  consume: () => Promise.resolve({ allowed: true, remaining: 1, retryAfterSeconds: 0 }),
  reset: () => Promise.resolve(),
};

export interface TestResponse {
  status: number;
  body: unknown;
  headers: Headers;
}

export interface RequestOptions {
  token?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

export interface Harness {
  db: Db;
  api: ApiDeps;
  app: ReturnType<typeof createApp>;
  supabase: TestSupabase;
  /** Default fake Claude transport (no network); unused when `options.transport` is given. */
  ai: FakeTutoriaAi;
  /** In-memory Storage (BE-ING-01) and job queue (§14) wired into the API (never run here). */
  storage: InMemoryObjectStorage;
  jobs: InMemoryJobQueue;
  logs: string[];
  /** Mutable clock (ms). */
  clock: { now: number };
  request(method: string, path: string, options?: RequestOptions): Promise<TestResponse>;
  /** Creates an `auth.users` row and returns its id and a guardian JWT. */
  newUser(options?: Partial<GuardianTokenOptions>): Promise<{ id: string; token: string }>;
  tokenFor(id: string, options?: Partial<GuardianTokenOptions>): Promise<string>;
  close(): Promise<void>;
}

export interface HarnessOptions {
  rateLimiter?: RateLimiter;
  /** Claude transport for packages/ai (never the network). Default: `FakeTutoriaAi`. */
  transport?: ClaudeTransport;
  photos?: TutorPhotoResolver;
  /** Replaces API seams (calendar/planner tests bring their own queue, uploads or secrets). */
  deps?: Pick<CreateApiDepsOptions, 'jobs' | 'uploads' | 'secrets'>;
}

export async function createHarness(options: HarnessOptions = {}): Promise<Harness> {
  const db = createDb({ connectionString: TEST_DATABASE_URL ?? '', max: 5 });
  const clock = { now: Date.now() };
  const now = (): Date => new Date(clock.now);
  const logs: string[] = [];
  const sink = new Writable({
    write(chunk: Buffer, _enc, cb) {
      logs.push(chunk.toString());
      cb();
    },
  });
  const logger = createLogger({ level: 'info' }, sink);
  const supabase = await createTestSupabase(now);
  const storage = new InMemoryObjectStorage(now);
  const jobs = new InMemoryJobQueue();
  const fakeAi = new FakeTutoriaAi();
  const ai: AiClient = createAiClient({
    transport: options.transport ?? fakeAi,
    usage: dbUsageRepository(db, 'tutor'),
    now,
    sleep: noSleep,
  });
  const api = createApiDeps({
    openapi: true,
    db,
    logger,
    now,
    ai,
    jobs,
    ...(options.photos ? { photos: options.photos } : {}),
    supabase: supabase.config,
    studentKeys: generateStudentKeys(),
    rateLimiter: options.rateLimiter ?? noLimit,
    storage,
    ...options.deps,
  });
  const app = createApp({ logger, api });
  const users: string[] = [];

  const tokenFor = (id: string, options: Partial<GuardianTokenOptions> = {}) =>
    supabase.sign({ email: `${id}@example.com`, ...options, sub: id });

  return {
    db,
    api,
    app,
    supabase,
    ai: fakeAi,
    storage,
    jobs,
    logs,
    clock,
    async request(method, path, options = {}) {
      const headers: Record<string, string> = { ...options.headers };
      if (options.token) headers['authorization'] = `Bearer ${options.token}`;
      let body: string | undefined;
      if (options.body !== undefined) {
        headers['content-type'] = 'application/json';
        body = JSON.stringify(options.body);
      }
      const res = await app.request(path, { method, headers, ...(body ? { body } : {}) });
      const text = await res.text();
      return {
        status: res.status,
        body: text === '' ? null : (JSON.parse(text) as unknown),
        headers: res.headers,
      };
    },
    async newUser(options = {}) {
      const id = randomUUID();
      users.push(id);
      await sql`insert into auth.users (id, email) values (${id}, ${`${id}@example.com`})`.execute(
        db,
      );
      return { id, token: await tokenFor(id, options) };
    },
    tokenFor,
    async close() {
      if (users.length > 0) {
        await sql`delete from families where id in (
          select family_id from profiles where auth_user_id = any(${users}::uuid[]))`.execute(db);
        await sql`delete from auth.users where id = any(${users}::uuid[])`.execute(db);
      }
      await db.destroy();
    },
  };
}
