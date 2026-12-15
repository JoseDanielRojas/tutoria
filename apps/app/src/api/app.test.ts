import type { BlockingError } from '@/features/guard/blocking-errors';
import { createLogger, type LogSink } from '@/lib/logger';

import { createAppClient, routeSessionEnd, withBlockingErrors } from './app';
import type { ApiClient, ApiResult } from './client';
import { MOCK_IDS } from './mocks/m1';

const fixed = (result: ApiResult): ApiClient => ({ request: async () => result });

describe('M01-R20 session ends', () => {
  it('signs the guardian out on this device', () => {
    const signOut = jest.fn(async () => undefined);
    const report = jest.fn();
    routeSessionEnd({ auth: 'guardian', reason: 'unauthorized' }, signOut, report);
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(report).not.toHaveBeenCalled();
  });

  it('sends a student back to the picker, and a revoked device to unlinked (M01-R14)', () => {
    const reported: BlockingError[] = [];
    const signOut = jest.fn(async () => undefined);
    routeSessionEnd({ auth: 'student', reason: 'unauthorized' }, signOut, (e) => reported.push(e));
    routeSessionEnd({ auth: 'student', reason: 'deviceRevoked' }, signOut, (e) => reported.push(e));
    expect(reported).toEqual([{ code: 'STUDENT_SIGNED_OUT' }, { code: 'DEVICE_REVOKED' }]);
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe('M01-R16 CONSENT_REQUIRED reaches the root guard', () => {
  it('reports the consent and still returns the error to the caller', async () => {
    const reported: BlockingError[] = [];
    const error = {
      kind: 'consentRequired',
      consent: 'ai_processing',
      studentId: MOCK_IDS.student,
    } as const;
    const client = withBlockingErrors(fixed({ ok: false, error }), (e) => reported.push(e));
    await expect(
      client.request({ method: 'GET', path: '/v1/x', auth: 'student' }),
    ).resolves.toEqual({ ok: false, error });
    expect(reported).toEqual([
      { code: 'CONSENT_REQUIRED', consent: 'ai_processing', studentId: MOCK_IDS.student },
    ]);
  });

  it('ignores consents the app cannot route yet and other errors', async () => {
    const report = jest.fn();
    const request = { method: 'GET', path: '/v1/x', auth: 'guardian' } as const;
    await withBlockingErrors(
      fixed({
        ok: false,
        error: { kind: 'consentRequired', consent: 'calendar_access', studentId: null },
      }),
      report,
    ).request(request);
    await withBlockingErrors(
      fixed({ ok: false, error: { kind: 'consentRequired', consent: null, studentId: null } }),
      report,
    ).request(request);
    await withBlockingErrors(fixed({ ok: false, error: { kind: 'forbidden' } }), report).request(
      request,
    );
    expect(report).not.toHaveBeenCalled();
  });
});

describe('M01-R20 app client', () => {
  it('without EXPO_PUBLIC_API_URL answers unknown and logs the route only', async () => {
    const logged: Parameters<LogSink>[0][] = [];
    const fetch = jest.fn();
    const client = createAppClient({
      baseUrl: undefined,
      supabase: null,
      fetch,
      log: createLogger((event) => logged.push(event)),
    });
    await expect(
      client.request({ method: 'GET', path: '/v1/schools', auth: 'guardian', query: { q: 'San' } }),
    ).resolves.toEqual({ ok: false, error: { kind: 'unknown', status: 0, code: null } });
    expect(fetch).not.toHaveBeenCalled();
    expect(logged).toEqual([
      { name: 'api.not_configured', data: { method: 'GET', route: '/v1/schools' } },
    ]);
  });

  it('routes a guardian 401 after the refresh to sign-out', async () => {
    const signOut = jest.fn(async () => ({ error: null }));
    const supabase = {
      auth: {
        getSession: async () => ({ data: { session: { access_token: 'g-1' } } }),
        refreshSession: async () => ({ data: { session: null }, error: new Error('expired') }),
        signOut,
      },
    };
    const fetch = jest.fn(
      async () =>
        new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'x' } }), {
          status: 401,
        }),
    );
    const client = createAppClient({
      baseUrl: 'https://api.test',
      supabase: supabase as unknown as Parameters<typeof createAppClient>[0]['supabase'],
      fetch,
      log: createLogger(() => undefined),
    });
    await expect(
      client.request({ method: 'GET', path: '/v1/me', auth: 'guardian' }),
    ).resolves.toEqual({ ok: false, error: { kind: 'unauthorized' } });
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});
