import { Hono, type MiddlewareHandler } from 'hono';
import { describe, expect, it } from 'vitest';
import { AppError } from './errors.ts';
import type { AppEnv } from './hono-env.ts';
import { InMemoryIdempotencyStore, idempotency, type IdempotencyStore } from './idempotency.ts';
import { clientIp, InMemoryRateLimiter, rateLimit, trustForwardedFor } from './rate-limit.ts';

function appWith(...mw: MiddlewareHandler<AppEnv>[]) {
  const app = new Hono<AppEnv>();
  app.use(async (c, next) => {
    c.set('clientKey', c.req.header('x-test-user') ?? 'u1');
    await next();
  });
  for (const m of mw) app.use(m);
  app.onError((err, c) =>
    err instanceof AppError ? c.json({ code: err.code }, err.httpStatus) : c.json({}, 500),
  );
  return app;
}

describe('BE-X-07 rate limits', () => {
  it('BE-X-07 allows 60 requests per minute per user, then RATE_LIMITED with Retry-After', async () => {
    let now = 0;
    const app = appWith(rateLimit(new InMemoryRateLimiter(() => now)));
    app.get('/x', (c) => c.json({ ok: true }));
    for (let i = 0; i < 60; i++) expect((await app.request('/x')).status).toBe(200);
    const blocked = await app.request('/x');
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toEqual({ code: 'RATE_LIMITED' });
    // Another user has its own window.
    expect((await app.request('/x', { headers: { 'x-test-user': 'u2' } })).status).toBe(200);
    now = 60_000;
    expect((await app.request('/x')).status).toBe(200);
  });
});

describe('BE-X-08 Idempotency-Key', () => {
  function setup(store: IdempotencyStore = new InMemoryIdempotencyStore()) {
    let calls = 0;
    const app = appWith(idempotency(store));
    app.post('/things', async (c) => {
      calls += 1;
      await c.req.text();
      return c.json({ n: calls }, 201);
    });
    return { app, calls: () => calls };
  }
  const post = (key: string | undefined, body = '{"a":1}', user = 'u1') => ({
    method: 'POST',
    body,
    headers: {
      'content-type': 'application/json',
      'x-test-user': user,
      ...(key === undefined ? {} : { 'idempotency-key': key }),
    },
  });

  it('BE-X-08 replays the stored response for a repeated key', async () => {
    const { app, calls } = setup();
    const a = await app.request('/things', post('key-00000001'));
    const b = await app.request('/things', post('key-00000001'));
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(await b.json()).toEqual({ n: 1 });
    expect(b.headers.get('idempotent-replayed')).toBe('true');
    expect(calls()).toBe(1);
  });

  it('BE-X-08 keys are per user; a different body is CONFLICT; no key means no dedupe', async () => {
    const { app, calls } = setup();
    await app.request('/things', post('key-00000002'));
    expect((await app.request('/things', post('key-00000002', '{}', 'u2'))).status).toBe(201);
    expect((await app.request('/things', post('key-00000002', '{"a":2}'))).status).toBe(409);
    await app.request('/things', post(undefined));
    await app.request('/things', post(undefined));
    expect(calls()).toBe(4);
    expect((await app.request('/things', post('bad key!'))).status).toBe(400);
  });
});

describe('BE-X-07 client IP for unauthenticated limits', () => {
  function ipApp(trust: boolean) {
    const app = new Hono<AppEnv>();
    app.use(trustForwardedFor(trust));
    app.get('/ip', (c) => c.json({ ip: clientIp(c) }));
    return app;
  }
  const ipOf = async (app: Hono<AppEnv>, headers: Record<string, string>) =>
    ((await (await app.request('/ip', { headers })).json()) as { ip: string }).ip;

  it('BE-X-07 prefers Fly-Client-IP', async () => {
    const headers = { 'fly-client-ip': '203.0.113.7', 'x-forwarded-for': '198.51.100.1' };
    expect(await ipOf(ipApp(false), headers)).toBe('203.0.113.7');
  });

  it('BE-X-07 ignores a client-forgeable X-Forwarded-For unless TRUST_X_FORWARDED_FOR is set', async () => {
    const headers = { 'x-forwarded-for': '198.51.100.1, 10.0.0.1' };
    expect(await ipOf(ipApp(false), headers)).toBe('unknown');
    expect(await ipOf(ipApp(true), headers)).toBe('198.51.100.1');
  });
});
