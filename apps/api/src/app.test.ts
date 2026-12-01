import { Writable } from 'node:stream';
import { ErrorResponse } from '@tutoria/contracts';
import { HTTPException } from 'hono/http-exception';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from './app.ts';
import { AppError } from './lib/errors.ts';
import { createLogger } from './lib/logger.ts';

function setup(readinessChecks?: Record<string, () => Promise<void>>) {
  const lines: string[] = [];
  const sink = new Writable({
    write(chunk: Buffer, _enc, cb) {
      lines.push(chunk.toString());
      cb();
    },
  });
  const logger = createLogger({ level: 'info' }, sink);
  const app = createApp({ logger, ...(readinessChecks ? { readinessChecks } : {}) });
  return { app, lines };
}

describe('BE-X-10 health', () => {
  it('BE-X-10 GET /healthz returns ok', async () => {
    const { app } = setup();
    const res = await app.request('/healthz');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('BE-X-10 GET /readyz returns 200 when all checks pass', async () => {
    const { app } = setup({ db: () => Promise.resolve() });
    const res = await app.request('/readyz');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok', checks: { db: 'ok' } });
  });

  it('BE-X-10 GET /readyz returns 503 when a check fails', async () => {
    const { app } = setup({ db: () => Promise.reject(new Error('down')) });
    const res = await app.request('/readyz');
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: 'unavailable', checks: { db: 'fail' } });
  });
});

describe('BE-X-04 error mapping', () => {
  it('BE-X-04 GET /v1 returns NOT_FOUND in the error envelope', async () => {
    const { app } = setup();
    const res = await app.request('/v1');
    expect(res.status).toBe(404);
    const body = ErrorResponse.parse(await res.json());
    expect(body.error.code).toBe('NOT_FOUND');
  });

  it('BE-X-04 maps AppError to its code and status', async () => {
    const { app } = setup();
    app.get('/boom/consent', () => {
      throw new AppError('CONSENT_REQUIRED', undefined, 'consent missing', {
        consent: 'minor_profile',
      });
    });
    const res = await app.request('/boom/consent');
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: {
        code: 'CONSENT_REQUIRED',
        message: 'consent missing',
        details: { consent: 'minor_profile' },
      },
    });
  });

  it('BE-X-04 honours an explicit http status', async () => {
    const { app } = setup();
    app.get('/boom/locked', () => {
      throw new AppError('RATE_LIMITED', 423);
    });
    const res = await app.request('/boom/locked');
    expect(res.status).toBe(423);
    expect(ErrorResponse.parse(await res.json()).error.code).toBe('RATE_LIMITED');
  });

  it('BE-X-04 maps ZodError to VALIDATION without echoing input values', async () => {
    const { app } = setup();
    app.post('/boom/validate', async (c) => {
      z.object({ age: z.number() }).parse(await c.req.json());
      return c.json({});
    });
    const res = await app.request('/boom/validate', {
      method: 'POST',
      body: JSON.stringify({ age: 'secret-value' }),
      headers: { 'content-type': 'application/json' },
    });
    expect(res.status).toBe(400);
    const text = await res.text();
    expect(text).not.toContain('secret-value');
    const body = ErrorResponse.parse(JSON.parse(text));
    expect(body.error.code).toBe('VALIDATION');
    expect(body.error.details).toEqual([{ path: ['age'], code: 'invalid_type' }]);
  });

  it('BE-X-04 maps malformed JSON to VALIDATION 400 without echoing the body', async () => {
    const { app, lines } = setup();
    app.post('/boom/json', async (c) => c.json(await c.req.json<unknown>()));
    const res = await app.request('/boom/json', {
      method: 'POST',
      body: '{bad json secret-value',
      headers: { 'content-type': 'application/json' },
    });
    expect(res.status).toBe(400);
    const text = await res.text();
    expect(text).not.toContain('secret-value');
    expect(ErrorResponse.parse(JSON.parse(text)).error.code).toBe('VALIDATION');
    expect(lines.join('')).not.toContain('secret-value');
    expect(lines.join('')).not.toContain('"level":50');
  });

  it.each([
    [400, 'VALIDATION'],
    [401, 'UNAUTHORIZED'],
    [413, 'VALIDATION'],
    [415, 'VALIDATION'],
    [429, 'RATE_LIMITED'],
  ] as const)('BE-X-04 keeps HTTPException client status %i as %s', async (status, code) => {
    const { app } = setup();
    app.get('/boom/http', () => {
      throw new HTTPException(status);
    });
    const res = await app.request('/boom/http');
    expect(res.status).toBe(status);
    expect(ErrorResponse.parse(await res.json()).error.code).toBe(code);
  });

  it('BE-X-04 maps HTTPException 5xx to INTERNAL 500', async () => {
    const { app } = setup();
    app.get('/boom/http5xx', () => {
      throw new HTTPException(502);
    });
    const res = await app.request('/boom/http5xx');
    expect(res.status).toBe(500);
    expect(ErrorResponse.parse(await res.json()).error.code).toBe('INTERNAL');
  });

  it('BE-X-06 maps unknown errors to INTERNAL and never returns or logs their message', async () => {
    const { app, lines } = setup();
    app.get('/boom/internal', () => {
      throw new Error('student wrote: mi correo es ana@example.com');
    });
    const res = await app.request('/boom/internal');
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(ErrorResponse.parse(JSON.parse(text)).error).toEqual({
      code: 'INTERNAL',
      message: 'INTERNAL',
    });
    expect(text).not.toContain('ana@example.com');
    expect(lines.join('')).not.toContain('ana@example.com');
    expect(lines.join('')).toContain('"code":"INTERNAL"');
  });

  it('BE-X-06 access log has ids and route only, never the request body', async () => {
    const { app, lines } = setup();
    app.post('/v1/echo', (c) => c.json({ ok: true }));
    const res = await app.request('/v1/echo', {
      method: 'POST',
      body: JSON.stringify({ text: 'mensaje privado del estudiante' }),
      headers: { 'content-type': 'application/json' },
    });
    expect(res.status).toBe(200);
    const log = lines.join('');
    expect(log).not.toContain('mensaje privado');
    expect(log).toContain('"route":"/v1/echo"');
    expect(log).toMatch(/"requestId":"[^"]+"/);
  });
});
