import { Writable } from 'node:stream';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.ts';
import { loadEnv } from '../env.ts';
import { CORS_ALLOW_HEADERS, corsMiddleware } from './cors.ts';
import { createLogger } from './logger.ts';

const APP = 'http://localhost:8081';
const logger = createLogger({ level: 'silent' }, new Writable({ write: (_c, _e, cb) => cb() }));

function preflight(origin: string, method = 'POST') {
  return {
    method: 'OPTIONS',
    headers: {
      Origin: origin,
      'Access-Control-Request-Method': method,
      'Access-Control-Request-Headers': 'authorization,content-type,idempotency-key,x-device-id',
    },
  };
}

describe('BE-X-11 CORS allowlist', () => {
  const app = createApp({ logger, corsAllowedOrigins: [APP] });

  it('BE-X-11 answers a preflight from an allowed origin with the app headers', async () => {
    const res = await app.request('/v1/students', preflight(APP));
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe(APP);
    expect(res.headers.get('access-control-allow-credentials')).toBeNull();
    const allowHeaders = (res.headers.get('access-control-allow-headers') ?? '').toLowerCase();
    for (const h of CORS_ALLOW_HEADERS) expect(allowHeaders).toContain(h.toLowerCase());
    expect(res.headers.get('access-control-allow-methods')).toContain('PATCH');
  });

  it('BE-X-11 gives no allow-origin to an origin not on the list', async () => {
    const res = await app.request('/v1/students', preflight('https://evil.example'));
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    const get = await app.request('/healthz', { headers: { Origin: 'https://evil.example' } });
    expect(get.status).toBe(200);
    expect(get.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('BE-X-11 adds the headers to normal and error responses', async () => {
    const ok = await app.request('/healthz', { headers: { Origin: APP } });
    expect(ok.headers.get('access-control-allow-origin')).toBe(APP);
    expect(ok.headers.get('access-control-expose-headers')).toContain('Retry-After');
    expect(ok.headers.get('access-control-expose-headers')).toContain('Idempotent-Replayed');
    const missing = await app.request('/v1/nope', { headers: { Origin: APP } });
    expect(missing.status).toBe(404);
    expect(missing.headers.get('access-control-allow-origin')).toBe(APP);
  });

  it('BE-X-11 with no allowlist adds no CORS headers and does not answer preflights', async () => {
    const closed = createApp({ logger });
    const res = await closed.request('/healthz', preflight(APP, 'GET'));
    expect(res.status).toBe(404);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    const get = await closed.request('/healthz', { headers: { Origin: APP } });
    expect(get.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('BE-X-11 SSE responses carry the allow-origin header', async () => {
    const sse = new Hono();
    sse.use(corsMiddleware([APP]));
    sse.post('/turns', (c) =>
      streamSSE(c, async (stream) => {
        await stream.writeSSE({ event: 'turn.accepted', data: '{}' });
      }),
    );
    const res = await sse.request('/turns', { method: 'POST', headers: { Origin: APP } });
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    expect(res.headers.get('access-control-allow-origin')).toBe(APP);
    expect(await res.text()).toContain('turn.accepted');
  });

  it('BE-X-11 CORS_ALLOWED_ORIGINS is a comma-separated list of origins', () => {
    const base = { DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' };
    expect(loadEnv(base).CORS_ALLOWED_ORIGINS).toEqual([]);
    expect(
      loadEnv({ ...base, CORS_ALLOWED_ORIGINS: `${APP}, https://app.tutoria.cr` })
        .CORS_ALLOWED_ORIGINS,
    ).toEqual([APP, 'https://app.tutoria.cr']);
    expect(() => loadEnv({ ...base, CORS_ALLOWED_ORIGINS: 'http://localhost:8081/' })).toThrow();
    expect(() => loadEnv({ ...base, CORS_ALLOWED_ORIGINS: '*' })).toThrow();
  });
});
