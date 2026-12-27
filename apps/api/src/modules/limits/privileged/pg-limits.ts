// Shared request limits in Postgres [BE-X-07, BE-X-08, DB-23]. The API runs on ≥ 2 machines
// (specs/backend.md §1), so windows and idempotency keys must not live in process memory.
// Both tables are service-only. Keys are stored as SHA-256 only (they contain user ids or
// client IPs); idempotency rows carry their owner so a family/student/user deletion removes
// them (cascade). `retention.purge` deletes expired rows.
import { createHash } from 'node:crypto';
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import { sql } from 'kysely';
import {
  IDEMPOTENCY_IN_FLIGHT_MS,
  IDEMPOTENCY_TTL_MS,
  type IdempotencyLookup,
  type IdempotencyOwner,
  type IdempotencyStore,
  type StoredResponse,
} from '../../../lib/idempotency.ts';
import type { RateLimiter, RateLimitResult } from '../../../lib/rate-limit.ts';

export function hashLimitKey(key: string): string {
  return createHash('sha256').update(key, 'utf8').digest('hex');
}

const LIMITS_SCOPE = { actor: 'limits', familyId: null, reason: 'rate_limit' } as const;

/** Fixed-window counter shared by every API machine. One upsert per request. */
export class PgRateLimiter implements RateLimiter {
  constructor(
    private readonly db: Db,
    private readonly now: () => number = Date.now,
  ) {}

  async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const nowMs = this.now();
    const now = new Date(nowMs);
    const row = await withServiceRole(this.db, LIMITS_SCOPE, (tx) =>
      tx
        .insertInto('api_rate_limits')
        .values({ key_hash: hashLimitKey(key), count: 1, reset_at: new Date(nowMs + windowMs) })
        .onConflict((oc) =>
          oc.column('key_hash').doUpdateSet({
            count: sql<number>`case when api_rate_limits.reset_at <= ${now} then 1
                                    else api_rate_limits.count + 1 end`,
            reset_at: sql<Date>`case when api_rate_limits.reset_at <= ${now}
                                     then excluded.reset_at else api_rate_limits.reset_at end`,
          }),
        )
        .returning(['count', 'reset_at'])
        .executeTakeFirstOrThrow(),
    );
    const allowed = row.count <= limit;
    return {
      allowed,
      remaining: Math.max(0, limit - row.count),
      retryAfterSeconds: allowed
        ? 0
        : Math.max(1, Math.ceil((row.reset_at.getTime() - nowMs) / 1000)),
    };
  }

  async reset(key: string): Promise<void> {
    await withServiceRole(this.db, LIMITS_SCOPE, (tx) =>
      tx.deleteFrom('api_rate_limits').where('key_hash', '=', hashLimitKey(key)).execute(),
    );
  }
}

/**
 * `Idempotency-Key` store shared by every API machine. A key is reserved for
 * `IDEMPOTENCY_IN_FLIGHT_MS` while the first request runs, so a request that died with its
 * machine does not block the key for a day; a completed response is kept `IDEMPOTENCY_TTL_MS`.
 */
export class PgIdempotencyStore implements IdempotencyStore {
  constructor(
    private readonly db: Db,
    private readonly now: () => number = Date.now,
  ) {}

  private scope(familyId: string | null) {
    return { actor: 'limits', familyId, reason: 'idempotency' } as const;
  }

  async begin(
    key: string,
    fingerprint: string,
    owner: IdempotencyOwner,
  ): Promise<IdempotencyLookup> {
    const nowMs = this.now();
    const now = new Date(nowMs);
    const keyHash = hashLimitKey(key);
    return withServiceRole(this.db, this.scope(owner.familyId), async (tx) => {
      const values = {
        key_hash: keyHash,
        family_id: owner.familyId,
        student_id: owner.studentId,
        auth_user_id: owner.authUserId,
        fingerprint,
        status: null,
        body: null,
        content_type: null,
        expires_at: new Date(nowMs + IDEMPOTENCY_IN_FLIGHT_MS),
      };
      // Reserve the key, or take over an expired entry.
      const reserved = await tx
        .insertInto('api_idempotency_keys')
        .values(values)
        .onConflict((oc) =>
          oc
            .column('key_hash')
            .doUpdateSet({ ...values, created_at: now })
            .where('api_idempotency_keys.expires_at', '<=', now),
        )
        .returning('key_hash')
        .executeTakeFirst();
      if (reserved) return { state: 'new' };

      const existing = await tx
        .selectFrom('api_idempotency_keys')
        .select(['fingerprint', 'status', 'body', 'content_type'])
        .where('key_hash', '=', keyHash)
        // By key only: the key already holds the caller's id, and the owner can change between
        // the first try and a retry (onboarding: new_guardian without a family → guardian).
        .executeTakeFirst();
      if (!existing) return { state: 'in_flight' }; // removed concurrently: let the client retry
      if (existing.status === null || existing.body === null) return { state: 'in_flight' };
      return {
        state: 'done',
        fingerprint: existing.fingerprint,
        response: {
          status: existing.status,
          body: existing.body,
          contentType: existing.content_type ?? 'application/json',
        },
      };
    });
  }

  async complete(
    key: string,
    fingerprint: string,
    response: StoredResponse,
    owner: IdempotencyOwner,
  ): Promise<void> {
    await withServiceRole(this.db, this.scope(owner.familyId), (tx) =>
      tx
        .updateTable('api_idempotency_keys')
        .set({
          fingerprint,
          status: response.status,
          body: response.body,
          content_type: response.contentType,
          expires_at: new Date(this.now() + IDEMPOTENCY_TTL_MS),
        })
        .where('key_hash', '=', hashLimitKey(key))
        .where(sql<boolean>`family_id is not distinct from ${owner.familyId}`)
        .execute(),
    );
  }

  async abort(key: string, owner: IdempotencyOwner): Promise<void> {
    await withServiceRole(this.db, this.scope(owner.familyId), (tx) =>
      tx
        .deleteFrom('api_idempotency_keys')
        .where('key_hash', '=', hashLimitKey(key))
        .where(sql<boolean>`family_id is not distinct from ${owner.familyId}`)
        .execute(),
    );
  }
}

/** Deletes expired windows and idempotency entries (`retention.purge`, DB-23). */
export async function purgeExpiredLimits(
  db: Db,
  now: Date,
): Promise<{ rateLimits: number; idempotencyKeys: number }> {
  return withServiceRole(
    db,
    { actor: 'limits', familyId: null, reason: 'retention.purge' },
    async (tx) => {
      const rl = await tx
        .deleteFrom('api_rate_limits')
        .where('reset_at', '<=', now)
        .executeTakeFirst();
      const ik = await tx
        .deleteFrom('api_idempotency_keys')
        .where('expires_at', '<=', now)
        .executeTakeFirst();
      return {
        rateLimits: Number(rl.numDeletedRows),
        idempotencyKeys: Number(ik.numDeletedRows),
      };
    },
  );
}
