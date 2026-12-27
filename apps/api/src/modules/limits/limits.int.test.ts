// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IDEMPOTENCY_IN_FLIGHT_MS, IDEMPOTENCY_TTL_MS } from '../../lib/idempotency.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';
import {
  hashLimitKey,
  PgIdempotencyStore,
  PgRateLimiter,
  purgeExpiredLimits,
} from './privileged/pg-limits.ts';

const noOwner = { familyId: null, studentId: null, authUserId: null };
const response = { status: 201, body: '{"id":"x"}', contentType: 'application/json' };

describe.skipIf(!TEST_DATABASE_URL)('DB-23 persistent request limits', () => {
  let h: Harness;
  const clockMs = (): number => h.clock.now;

  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.close();
  });

  describe('BE-X-07 PgRateLimiter', () => {
    it('BE-X-07 counts one window across API machines, then resets with the window', async () => {
      const key = `general:user:${randomUUID()}`;
      // Two limiter instances = two API machines sharing Postgres.
      const a = new PgRateLimiter(h.db, clockMs);
      const b = new PgRateLimiter(h.db, clockMs);
      expect(await a.consume(key, 3, 60_000)).toEqual({
        allowed: true,
        remaining: 2,
        retryAfterSeconds: 0,
      });
      expect((await b.consume(key, 3, 60_000)).remaining).toBe(1);
      expect((await a.consume(key, 3, 60_000)).allowed).toBe(true);
      h.clock.now += 20_000;
      expect(await b.consume(key, 3, 60_000)).toEqual({
        allowed: false,
        remaining: 0,
        retryAfterSeconds: 40,
      });
      h.clock.now += 40_000;
      expect(await a.consume(key, 3, 60_000)).toMatchObject({ allowed: true, remaining: 2 });
    });

    it('BE-X-07 survives a restart (new instance) and reset() forgets the key', async () => {
      const key = `guardian-pin-change:${randomUUID()}`;
      for (let i = 0; i < 5; i++) await new PgRateLimiter(h.db, clockMs).consume(key, 5, 900_000);
      const restarted = new PgRateLimiter(h.db, clockMs);
      expect((await restarted.consume(key, 5, 900_000)).allowed).toBe(false);
      await restarted.reset(key);
      expect((await restarted.consume(key, 5, 900_000)).allowed).toBe(true);
    });

    it('DB-23 stores only a hash of the key (user ids and IPs never in clear)', async () => {
      const key = `general:ip:203.0.113.${Math.floor(Math.random() * 200)}:${randomUUID()}`;
      await new PgRateLimiter(h.db, clockMs).consume(key, 60, 60_000);
      const rows = await sql<{ key_hash: string }>`
        select key_hash from api_rate_limits where key_hash = ${hashLimitKey(key)}`.execute(h.db);
      expect(rows.rows).toHaveLength(1);
      expect(rows.rows[0]?.key_hash).toMatch(/^[0-9a-f]{64}$/);
    });

    it('BE-X-07 limits HTTP requests by client IP with the shared limiter', async () => {
      const ip = `198.51.100.${Math.floor(Math.random() * 250)}-${randomUUID()}`;
      const limited = await createHarness({ rateLimiter: new PgRateLimiter(h.db, clockMs) });
      try {
        const get = () =>
          limited.app.request('/v1/legal/versions', { headers: { 'fly-client-ip': ip } });
        for (let i = 0; i < 60; i++) expect((await get()).status).toBe(200);
        const blocked = await get();
        expect(blocked.status).toBe(429);
        expect(blocked.headers.get('retry-after')).not.toBeNull();
      } finally {
        await limited.close();
      }
    });
  });

  describe('BE-X-08 PgIdempotencyStore', () => {
    it('BE-X-08 reserves a key, reports in-flight to another machine, then replays', async () => {
      const key = `user:${randomUUID()}:POST:/v1/students:key-0001`;
      const a = new PgIdempotencyStore(h.db, clockMs);
      const b = new PgIdempotencyStore(h.db, clockMs);
      expect(await a.begin(key, 'fp1', noOwner)).toEqual({ state: 'new' });
      expect(await b.begin(key, 'fp1', noOwner)).toEqual({ state: 'in_flight' });
      await a.complete(key, 'fp1', response, noOwner);
      expect(await b.begin(key, 'fp1', noOwner)).toEqual({
        state: 'done',
        fingerprint: 'fp1',
        response,
      });
      // Kept 24 h, then the key is free again.
      h.clock.now += IDEMPOTENCY_TTL_MS;
      expect(await b.begin(key, 'fp2', noOwner)).toEqual({ state: 'new' });
    });

    it('BE-X-08 abort frees the key; a reservation left by a dead machine expires', async () => {
      const key = `user:${randomUUID()}:POST:/v1/consents:key-0002`;
      const store = new PgIdempotencyStore(h.db, clockMs);
      expect(await store.begin(key, 'fp', noOwner)).toEqual({ state: 'new' });
      await store.abort(key, noOwner);
      expect(await store.begin(key, 'fp', noOwner)).toEqual({ state: 'new' });
      h.clock.now += IDEMPOTENCY_IN_FLIGHT_MS - 1000;
      expect(await store.begin(key, 'fp', noOwner)).toEqual({ state: 'in_flight' });
      h.clock.now += 1000;
      expect(await store.begin(key, 'fp', noOwner)).toEqual({ state: 'new' });
    });
  });

  it('DB-23 retention.purge deletes expired windows and idempotency entries only', async () => {
    // Own clock in the real present: other test files share these tables, so purge only
    // what is already expired in real time.
    const t = { now: Date.now() };
    const live = `general:user:${randomUUID()}`;
    const old = `general:user:${randomUUID()}`;
    const limiter = new PgRateLimiter(h.db, () => t.now);
    await limiter.consume(live, 60, 3_600_000);
    t.now -= 60_000;
    await limiter.consume(old, 60, 1_000);
    t.now -= IDEMPOTENCY_IN_FLIGHT_MS;
    const idem = `user:${randomUUID()}:POST:/v1/x:key-0003`;
    await new PgIdempotencyStore(h.db, () => t.now).begin(idem, 'fp', noOwner);

    const purged = await purgeExpiredLimits(h.db, new Date());
    expect(purged.rateLimits).toBeGreaterThanOrEqual(1);
    expect(purged.idempotencyKeys).toBeGreaterThanOrEqual(1);
    const left = await sql<{ key_hash: string }>`
      select key_hash from api_rate_limits
      where key_hash in (${hashLimitKey(live)}, ${hashLimitKey(old)})`.execute(h.db);
    expect(left.rows.map((r) => r.key_hash)).toEqual([hashLimitKey(live)]);
    const idemLeft = await sql<{ n: number }>`
      select count(*)::int as n from api_idempotency_keys
      where key_hash = ${hashLimitKey(idem)}`.execute(h.db);
    expect(idemLeft.rows[0]?.n).toBe(0);
  });
});
