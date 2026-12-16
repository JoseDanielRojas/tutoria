import type { StudentSession, StudentSessionStore } from '@/features/student-mode/student-session';
import type { LogSink } from '@/lib/logger';
import { createLogger } from '@/lib/logger';

import { createApiClient, type GuardianTokens, type SessionEnd } from './client';

const BASE = 'https://api.test';
const NOW = new Date('2026-12-03T12:00:00Z');
const LATER = '2026-12-03T12:15:00Z';
const PAST = '2026-12-03T11:59:00Z';

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

const apiError = (status: number, code: string, details?: unknown) =>
  json(status, { error: { code, message: code, ...(details ? { details } : {}) } });

const auth = (init: RequestInit) => (init.headers as Record<string, string>).Authorization;

function session(n: number, accessTokenExpiresAt = LATER): StudentSession {
  return {
    studentId: '7d0c3f2a-1b2c-4d5e-8f90-a1b2c3d4e5f6',
    accessToken: `access-${n}`,
    accessTokenExpiresAt,
    refreshToken: `refresh-${n}`.padEnd(40, 'x'),
    refreshTokenExpiresAt: '2027-01-03T12:00:00Z',
  };
}

function memoryStore(initial: StudentSession | null) {
  let current = initial;
  const store = {
    load: jest.fn<Promise<StudentSession | null>, []>(async () => current),
    save: jest.fn<Promise<void>, [StudentSession]>(async (next) => {
      current = next;
    }),
    clear: jest.fn<Promise<void>, []>(async () => {
      current = null;
    }),
  } satisfies StudentSessionStore;
  return { store, current: () => current };
}

function setup({
  handler,
  student = null,
  guardian,
}: {
  handler: Handler;
  student?: StudentSession | null;
  guardian?: Partial<GuardianTokens>;
}) {
  const fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init ?? {}),
  );
  const sessions = memoryStore(student);
  const ends: SessionEnd[] = [];
  const logged: Parameters<LogSink>[0][] = [];
  const guardianTokens: GuardianTokens = {
    accessToken: guardian?.accessToken ?? (async () => 'g-access-1'),
    refresh: guardian?.refresh ?? (async () => 'g-access-2'),
  };
  const client = createApiClient({
    baseUrl: `${BASE}/`,
    guardian: guardianTokens,
    student: sessions.store,
    fetch: fetch as unknown as typeof globalThis.fetch,
    now: () => NOW,
    log: createLogger((event) => logged.push(event)),
    onSessionEnd: (end) => ends.push(end),
  });
  const calls = (path: string) =>
    fetch.mock.calls.filter(([url]) => String(url).startsWith(BASE + path));
  return { client, fetch, sessions, ends, logged, calls };
}

describe('M01-R20 API client transport', () => {
  it('sends the guardian token, the query and a JSON body, and returns the parsed body', async () => {
    const { client, fetch } = setup({ handler: () => json(200, { ok: 1 }) });
    const result = await client.request({
      method: 'POST',
      path: '/v1/students',
      auth: 'guardian',
      query: { q: 'San José' },
      body: { displayName: 'Sofi' },
    });
    expect(result).toEqual({ ok: true, status: 200, data: { ok: 1 } });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(`${BASE}/v1/students?q=San+Jos%C3%A9`);
    expect(auth(init!)).toBe('Bearer g-access-1');
    expect(init!.body).toBe('{"displayName":"Sofi"}');
  });

  it('returns null data for an empty body', async () => {
    const { client } = setup({ handler: () => new Response(null, { status: 204 }) });
    await expect(
      client.request({ method: 'DELETE', path: '/v1/devices/d1', auth: 'guardian' }),
    ).resolves.toEqual({ ok: true, status: 204, data: null });
  });

  it('maps a network failure to offline', async () => {
    const { client } = setup({
      handler: () => {
        throw new TypeError('Network request failed');
      },
    });
    await expect(
      client.request({ method: 'GET', path: '/v1/me', auth: 'guardian' }),
    ).resolves.toEqual({
      ok: false,
      error: { kind: 'offline' },
    });
  });

  it('sends no token for auth none', async () => {
    const { client, fetch } = setup({ handler: () => json(201, {}) });
    await client.request({ method: 'POST', path: '/v1/student-sessions', auth: 'none', body: {} });
    expect(auth(fetch.mock.calls[0]![1]!)).toBeUndefined();
  });

  describe('guardian UNAUTHORIZED', () => {
    it('refreshes once and retries with the new token', async () => {
      const refresh = jest.fn(async () => 'g-access-2');
      const { client, fetch, ends } = setup({
        guardian: { refresh },
        handler: (_url, init) =>
          auth(init) === 'Bearer g-access-2' ? json(200, {}) : apiError(401, 'UNAUTHORIZED'),
      });
      const result = await client.request({ method: 'GET', path: '/v1/me', auth: 'guardian' });
      expect(result.ok).toBe(true);
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(ends).toEqual([]);
    });

    it('ends the guardian session when the retry is still UNAUTHORIZED', async () => {
      const refresh = jest.fn(async () => 'g-access-2');
      const { client, fetch, ends } = setup({
        guardian: { refresh },
        handler: () => apiError(401, 'UNAUTHORIZED'),
      });
      const result = await client.request({ method: 'GET', path: '/v1/me', auth: 'guardian' });
      expect(result).toEqual({ ok: false, error: { kind: 'unauthorized' } });
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(ends).toEqual([{ auth: 'guardian', reason: 'unauthorized' }]);
    });

    it('shares one refresh between concurrent requests', async () => {
      const refresh = jest.fn(async () => 'g-access-2');
      const { client } = setup({
        guardian: { refresh },
        handler: (_url, init) =>
          auth(init) === 'Bearer g-access-2' ? json(200, {}) : apiError(401, 'UNAUTHORIZED'),
      });
      const results = await Promise.all(
        ['/v1/me', '/v1/students', '/v1/devices'].map((path) =>
          client.request({ method: 'GET', path, auth: 'guardian' }),
        ),
      );
      expect(results.every((r) => r.ok)).toBe(true);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('ends the session without a request when signed out and the refresh fails', async () => {
      const { client, fetch, ends } = setup({
        guardian: { accessToken: async () => null, refresh: async () => null },
        handler: () => json(200, {}),
      });
      const result = await client.request({ method: 'GET', path: '/v1/me', auth: 'guardian' });
      expect(result).toEqual({ ok: false, error: { kind: 'unauthorized' } });
      expect(fetch).not.toHaveBeenCalled();
      expect(ends).toEqual([{ auth: 'guardian', reason: 'unauthorized' }]);
    });
  });

  describe('PIN_INCORRECT never refreshes or signs out', () => {
    it('M01-AC14 for the guardian PIN verify', async () => {
      const refresh = jest.fn(async () => 'g-access-2');
      const { client, fetch, ends } = setup({
        guardian: { refresh },
        handler: () => apiError(422, 'PIN_INCORRECT', { attemptsRemaining: 3 }),
      });
      const result = await client.request({
        method: 'POST',
        path: '/v1/me/pin/verify',
        auth: 'guardian',
        body: { pin: '0000' },
      });
      expect(result).toEqual({ ok: false, error: { kind: 'pinIncorrect', attemptsRemaining: 3 } });
      expect(refresh).not.toHaveBeenCalled();
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(ends).toEqual([]);
    });

    it('M01-AC14 for a student request', async () => {
      const { client, calls, sessions, ends } = setup({
        student: session(1),
        handler: () => apiError(422, 'PIN_INCORRECT', { attemptsRemaining: 2 }),
      });
      const result = await client.request({ method: 'POST', path: '/v1/x', auth: 'student' });
      expect(result.ok).toBe(false);
      expect(calls('/v1/student-sessions/refresh')).toHaveLength(0);
      expect(sessions.store.clear).not.toHaveBeenCalled();
      expect(ends).toEqual([]);
    });
  });

  describe('student token refresh', () => {
    function rotatingApi(onRefresh?: (body: { refreshToken: string }) => void) {
      let issued = 1;
      const used = new Set<string>();
      const handler: Handler = (url, init) => {
        if (url.endsWith('/v1/student-sessions/refresh')) {
          const body = JSON.parse(String(init.body)) as { refreshToken: string };
          onRefresh?.(body);
          // A reused refresh token revokes the session (BE-AUTH-06).
          if (used.has(body.refreshToken)) return apiError(401, 'DEVICE_REVOKED');
          used.add(body.refreshToken);
          issued += 1;
          return json(200, session(issued));
        }
        return auth(init) === `Bearer access-${issued}` && issued > 1
          ? json(200, { token: auth(init) })
          : apiError(401, 'UNAUTHORIZED');
      };
      return handler;
    }

    it('M01-AC14 three requests with an expired token send exactly one refresh and all retry with the new token', async () => {
      const { client, calls, sessions } = setup({ student: session(1), handler: rotatingApi() });
      const results = await Promise.all(
        ['/v1/a', '/v1/b', '/v1/c'].map((path) =>
          client.request({ method: 'GET', path, auth: 'student' }),
        ),
      );
      expect(calls('/v1/student-sessions/refresh')).toHaveLength(1);
      expect(results).toEqual(
        Array(3).fill({ ok: true, status: 200, data: { token: 'Bearer access-2' } }),
      );
      expect(sessions.current()).toEqual(session(2));
    });

    it('M01-AC14 refreshes before sending when the stored access token has expired', async () => {
      const { client, calls, fetch } = setup({ student: session(1, PAST), handler: rotatingApi() });
      const results = await Promise.all(
        ['/v1/a', '/v1/b', '/v1/c'].map((path) =>
          client.request({ method: 'GET', path, auth: 'student' }),
        ),
      );
      expect(results.every((r) => r.ok)).toBe(true);
      expect(calls('/v1/student-sessions/refresh')).toHaveLength(1);
      // No request went out with the expired token.
      expect(fetch.mock.calls.filter(([, init]) => auth(init!) === 'Bearer access-1')).toHaveLength(
        0,
      );
    });

    it('stores the new tokens before any retry uses them', async () => {
      const order: string[] = [];
      const api = rotatingApi();
      const { client, sessions } = setup({
        student: session(1),
        handler: (url, init) => {
          if (!url.endsWith('/refresh') && auth(init) === 'Bearer access-2') order.push('retry');
          return api(url, init);
        },
      });
      const save = sessions.store.save.getMockImplementation()!;
      sessions.store.save.mockImplementation(async (next) => {
        order.push('save');
        await save(next);
      });
      await client.request({ method: 'GET', path: '/v1/a', auth: 'student' });
      expect(order).toEqual(['save', 'retry']);
    });

    it('never sends a used refresh token when a 401 arrives after the rotation', async () => {
      const sent: string[] = [];
      const api = rotatingApi((body) => sent.push(body.refreshToken));
      let releaseB = () => undefined as void;
      const gate = new Promise<void>((resolve) => {
        releaseB = resolve;
      });
      const { client } = setup({
        student: session(1),
        handler: async (url, init) => {
          // `/v1/b` went out with the old token; its 401 arrives once the rotation is done.
          if (url.endsWith('/v1/b') && auth(init) === 'Bearer access-1') {
            await gate;
            return apiError(401, 'UNAUTHORIZED');
          }
          return api(url, init);
        },
      });
      const late = client.request({ method: 'GET', path: '/v1/b', auth: 'student' });
      await expect(
        client.request({ method: 'GET', path: '/v1/a', auth: 'student' }),
      ).resolves.toMatchObject({ ok: true });
      releaseB();
      await expect(late).resolves.toEqual({
        ok: true,
        status: 200,
        data: { token: 'Bearer access-2' },
      });
      expect(sent).toHaveLength(1);
    });

    it('ends the student session when the refresh token is rejected', async () => {
      const { client, sessions, ends } = setup({
        student: session(1),
        handler: (url) =>
          url.endsWith('/refresh') ? apiError(401, 'UNAUTHORIZED') : apiError(401, 'UNAUTHORIZED'),
      });
      const result = await client.request({ method: 'GET', path: '/v1/a', auth: 'student' });
      expect(result).toEqual({ ok: false, error: { kind: 'unauthorized' } });
      expect(sessions.current()).toBeNull();
      expect(ends).toEqual([{ auth: 'student', reason: 'unauthorized' }]);
    });

    it('reports DEVICE_REVOKED from the refresh as an unlinked device', async () => {
      const { client, ends } = setup({
        student: session(1),
        handler: (url) =>
          url.endsWith('/refresh')
            ? apiError(401, 'DEVICE_REVOKED')
            : apiError(401, 'UNAUTHORIZED'),
      });
      const result = await client.request({ method: 'GET', path: '/v1/a', auth: 'student' });
      expect(result).toEqual({ ok: false, error: { kind: 'deviceRevoked' } });
      expect(ends).toEqual([{ auth: 'student', reason: 'deviceRevoked' }]);
    });

    it('reports DEVICE_REVOKED on a request without refreshing', async () => {
      const { client, calls, sessions, ends } = setup({
        student: session(1),
        handler: () => apiError(401, 'DEVICE_REVOKED'),
      });
      const result = await client.request({ method: 'GET', path: '/v1/a', auth: 'student' });
      expect(result).toEqual({ ok: false, error: { kind: 'deviceRevoked' } });
      expect(calls('/v1/student-sessions/refresh')).toHaveLength(0);
      expect(sessions.current()).toBeNull();
      expect(ends).toEqual([{ auth: 'student', reason: 'deviceRevoked' }]);
    });

    it('keeps the session when the refresh is offline', async () => {
      const { client, sessions, ends } = setup({
        student: session(1),
        handler: (url) => {
          if (url.endsWith('/refresh')) throw new TypeError('Network request failed');
          return apiError(401, 'UNAUTHORIZED');
        },
      });
      const result = await client.request({ method: 'GET', path: '/v1/a', auth: 'student' });
      expect(result).toEqual({ ok: false, error: { kind: 'offline' } });
      expect(sessions.current()).toEqual(session(1));
      expect(ends).toEqual([]);
    });

    it('goes to the picker without a request when no student session is stored', async () => {
      const { client, fetch, ends } = setup({ student: null, handler: () => json(200, {}) });
      const result = await client.request({ method: 'GET', path: '/v1/a', auth: 'student' });
      expect(result).toEqual({ ok: false, error: { kind: 'unauthorized' } });
      expect(fetch).not.toHaveBeenCalled();
      expect(ends).toEqual([{ auth: 'student', reason: 'unauthorized' }]);
    });
  });

  it('M01-R18 logs failures with the route and code only', async () => {
    const { client, logged } = setup({
      handler: () => apiError(400, 'VALIDATION', { fields: { displayName: 'Sofía' } }),
    });
    await client.request({
      method: 'POST',
      path: '/v1/students',
      auth: 'guardian',
      query: { q: 'Sofía' },
      body: { displayName: 'Sofía', pin: '1234' },
    });
    expect(logged).toEqual([
      {
        name: 'api.error',
        data: { method: 'POST', route: '/v1/students', status: 400, code: 'validation' },
      },
    ]);
  });
});

describe('M05-R04 streamed responses', () => {
  const turn = {
    method: 'POST' as const,
    path: '/v1/sessions/s1/turns',
    auth: 'student' as const,
    body: { clientTurnId: 'c1', input: { kind: 'start' } },
    stream: true,
  };

  it('asks for an event stream with the student token and returns the body unread', async () => {
    const { client, fetch } = setup({
      student: session(1),
      handler: () =>
        new Response('event: turn.accepted\n\n', {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream', 'Idempotent-Replayed': 'true' },
        }),
    });
    const result = await client.request(turn);
    if (!result.ok) throw new Error('expected a stream');
    expect(result.data).toBeNull();
    expect(result.stream?.headers.get('Idempotent-Replayed')).toBe('true');
    expect(await new Response(result.stream?.body).text()).toBe('event: turn.accepted\n\n');
    const init = fetch.mock.calls[0]![1]!;
    expect((init.headers as Record<string, string>).Accept).toBe('text/event-stream');
    expect(auth(init)).toBe('Bearer access-1');
  });

  it('refreshes once on UNAUTHORIZED and then streams', async () => {
    let turns = 0;
    const { client, sessions } = setup({
      student: session(1),
      handler: (url) => {
        if (url.endsWith('/refresh')) return json(200, session(2));
        turns += 1;
        return turns === 1
          ? apiError(401, 'UNAUTHORIZED')
          : new Response('data: x\n\n', { status: 200 });
      },
    });
    const result = await client.request(turn);
    expect(result.ok && result.stream).toBeTruthy();
    expect(sessions.current()?.accessToken).toBe('access-2');
  });

  it('reads an error response as the JSON envelope', async () => {
    const { client } = setup({
      student: session(1),
      handler: () => apiError(402, 'AI_BUDGET_EXCEEDED'),
    });
    await expect(client.request(turn)).resolves.toEqual({
      ok: false,
      error: { kind: 'aiBudgetExceeded' },
    });
  });

  it('uses streamFetch for stream requests and fetch for the rest', async () => {
    const plain = jest.fn(async () => json(200, {}));
    const streaming = jest.fn(async () => new Response('data: x\n\n', { status: 200 }));
    const client = createApiClient({
      baseUrl: BASE,
      guardian: { accessToken: async () => 'g', refresh: async () => null },
      student: memoryStore(session(1)).store,
      fetch: plain as unknown as typeof globalThis.fetch,
      streamFetch: streaming,
      now: () => NOW,
    });
    await client.request(turn);
    await client.request({ method: 'GET', path: '/v1/sessions/s1', auth: 'student' });
    expect(streaming).toHaveBeenCalledTimes(1);
    expect(plain).toHaveBeenCalledTimes(1);
  });
});
