import { createHash } from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import type { AuthContext } from './auth/context.ts';
import { AppError } from './errors.ts';
import type { AppEnv } from './hono-env.ts';

/**
 * `Idempotency-Key` support for mutating endpoints [BE-X-08]. Storage-agnostic: the API uses the
 * Postgres store shared by every machine (`modules/limits/privileged/pg-limits.ts`, DB-23); the
 * in-memory store is for unit tests and local tools.
 */
export interface StoredResponse {
  status: number;
  body: string;
  contentType: string;
}

export type IdempotencyLookup =
  | { state: 'new' }
  | { state: 'in_flight' }
  | { state: 'done'; fingerprint: string; response: StoredResponse };

/** Who the stored response belongs to, so deleting them deletes it too (DB-23). */
export interface IdempotencyOwner {
  familyId: string | null;
  studentId: string | null;
  authUserId: string | null;
}

export interface IdempotencyStore {
  /** Returns the existing entry, or reserves the key and returns `new`. */
  begin(key: string, fingerprint: string, owner: IdempotencyOwner): Promise<IdempotencyLookup>;
  complete(
    key: string,
    fingerprint: string,
    response: StoredResponse,
    owner: IdempotencyOwner,
  ): Promise<void>;
  abort(key: string, owner: IdempotencyOwner): Promise<void>;
}

/** A completed response is replayed for 24 h. */
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
/** A reservation whose request never finished (e.g. the machine died) frees the key after this. */
export const IDEMPOTENCY_IN_FLIGHT_MS = 5 * 60 * 1000;
const TTL_MS = IDEMPOTENCY_TTL_MS;

export class InMemoryIdempotencyStore implements IdempotencyStore {
  private readonly entries = new Map<
    string,
    { expiresAt: number; fingerprint: string; response?: StoredResponse }
  >();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly maxEntries = 10_000,
  ) {}

  begin(key: string, fingerprint: string): Promise<IdempotencyLookup> {
    const now = this.now();
    const entry = this.entries.get(key);
    if (entry && entry.expiresAt > now) {
      return Promise.resolve(
        entry.response
          ? { state: 'done', fingerprint: entry.fingerprint, response: entry.response }
          : { state: 'in_flight' },
      );
    }
    if (this.entries.size >= this.maxEntries) {
      for (const [k, e] of this.entries) if (e.expiresAt <= now) this.entries.delete(k);
      for (const k of this.entries.keys()) {
        if (this.entries.size < this.maxEntries) break;
        this.entries.delete(k);
      }
    }
    this.entries.set(key, { expiresAt: now + TTL_MS, fingerprint });
    return Promise.resolve({ state: 'new' });
  }

  complete(key: string, fingerprint: string, response: StoredResponse): Promise<void> {
    this.entries.set(key, { expiresAt: this.now() + TTL_MS, fingerprint, response });
    return Promise.resolve();
  }

  abort(key: string): Promise<void> {
    this.entries.delete(key);
    return Promise.resolve();
  }
}

export function idempotencyOwner(auth: AuthContext | undefined): IdempotencyOwner {
  if (auth === undefined) return { familyId: null, studentId: null, authUserId: null };
  switch (auth.kind) {
    case 'guardian':
      return { familyId: auth.familyId, studentId: null, authUserId: auth.authUserId };
    case 'student':
      return { familyId: auth.familyId, studentId: auth.studentId, authUserId: null };
    case 'new_guardian':
    case 'admin':
      return { familyId: null, studentId: null, authUserId: auth.authUserId };
  }
}

const KEY_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

/**
 * Replays the stored response when the same caller repeats a request with the same
 * `Idempotency-Key`. Reusing a key with a different body, or while the first request is still
 * running, is `CONFLICT`. Only successful responses are stored; errors can be retried.
 * Must run after `authenticate` so keys are scoped per caller.
 */
export function idempotency(store: IdempotencyStore): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const header = c.req.header('idempotency-key');
    if (header === undefined) {
      await next();
      return;
    }
    if (!KEY_PATTERN.test(header)) {
      throw new AppError('VALIDATION', undefined, 'Invalid Idempotency-Key');
    }
    const subject = c.get('clientKey') ?? 'anonymous';
    const owner = idempotencyOwner(c.get('auth'));
    const key = `${subject}:${c.req.method}:${c.req.path}:${header}`;
    const fingerprint = createHash('sha256')
      .update(await c.req.text())
      .digest('hex');

    const existing = await store.begin(key, fingerprint, owner);
    if (existing.state === 'in_flight') {
      throw new AppError('CONFLICT', undefined, 'Request with this Idempotency-Key in progress');
    }
    if (existing.state === 'done') {
      if (existing.fingerprint !== fingerprint) {
        throw new AppError('CONFLICT', undefined, 'Idempotency-Key reused with another body');
      }
      return new Response(existing.response.body, {
        status: existing.response.status,
        headers: { 'content-type': existing.response.contentType, 'idempotent-replayed': 'true' },
      });
    }

    try {
      await next();
    } catch (err) {
      await store.abort(key, owner);
      throw err;
    }
    if (c.res.status >= 500 || c.error !== undefined) {
      await store.abort(key, owner);
      return;
    }
    await store.complete(
      key,
      fingerprint,
      {
        status: c.res.status,
        body: await c.res.clone().text(),
        contentType: c.res.headers.get('content-type') ?? 'application/json',
      },
      owner,
    );
  };
}
