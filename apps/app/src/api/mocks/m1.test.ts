import {
  ConsentList,
  DeviceList,
  ErrorResponse,
  GuardianMe,
  LegalVersions,
  PairDeviceResponse,
  PinIncorrectDetails,
  SchoolSearchResponse,
  Student,
  StudentSessionResponse,
} from '@tutoria/contracts';

import { createLogger, type LogSink } from '@/lib/logger';

import type { ApiClient, ApiRequest, ApiResult } from '../client';
import { classifyError } from '../errors';
import { createM1Api } from '../m1';

import {
  MOCK_IDS,
  mockConsentState,
  mockDevice,
  mockError,
  mockGuardianMe,
  mockLegalDocuments,
  mockNewGuardianMe,
  mockPairDevice,
  mockSchools,
  mockStudent,
  mockStudentSession,
} from './m1';

describe('M01-R20 M1 mocks match the contract', () => {
  it.each([
    ['GuardianMe', GuardianMe, mockGuardianMe()],
    ['GuardianMe before onboarding', GuardianMe, mockNewGuardianMe],
    ['Student', Student, mockStudent({ schoolId: null, schoolName: 'Escuela del barrio' })],
    ['LegalVersions', LegalVersions, { documents: mockLegalDocuments }],
    [
      'ConsentList',
      ConsentList,
      {
        consents: [
          mockConsentState(),
          mockConsentState({ type: 'ai_processing', studentId: MOCK_IDS.student, granted: false }),
        ],
      },
    ],
    [
      'DeviceList',
      DeviceList,
      { devices: [mockDevice(), mockDevice({ revokedAt: '2026-12-02T10:00:00Z' })] },
    ],
    ['PairDeviceResponse', PairDeviceResponse, mockPairDevice],
    ['StudentSessionResponse', StudentSessionResponse, mockStudentSession()],
    ['SchoolSearchResponse', SchoolSearchResponse, { schools: mockSchools }],
    ['ErrorResponse', ErrorResponse, mockError('PIN_INCORRECT', { attemptsRemaining: 2 })],
    ['PinIncorrectDetails', PinIncorrectDetails, { attemptsRemaining: 2 }],
  ])('%s', (_name, schema, value) => {
    const parsed = schema.safeParse(value);
    expect(parsed.error?.issues ?? []).toEqual([]);
  });
});

/** A client that answers each request with `respond` and records what it was asked. */
function fakeClient(respond: (request: ApiRequest) => ApiResult) {
  const requests: ApiRequest[] = [];
  const client: ApiClient = {
    request: async (request) => {
      requests.push(request);
      return respond(request);
    },
  };
  return { client, requests };
}

const ok = (data: unknown, status = 200): ApiResult => ({ ok: true, status, data });

describe('M01-R20 M1 endpoints', () => {
  it('parses a response with its contract schema', async () => {
    const { client, requests } = fakeClient(() => ok(mockGuardianMe()));
    const result = await createM1Api(client).guardianMe();
    expect(result).toEqual({ ok: true, data: mockGuardianMe() });
    expect(requests).toEqual([{ method: 'GET', path: '/v1/me', auth: 'guardian' }]);
  });

  it('maps a 2xx body outside the contract to unknown and logs the route only', async () => {
    const logged: Parameters<LogSink>[0][] = [];
    const { client } = fakeClient(() =>
      ok({ students: [{ id: 'not-a-uuid', displayName: 'Sofi' }] }),
    );
    const api = createM1Api(
      client,
      createLogger((event) => logged.push(event)),
    );
    await expect(api.listStudents()).resolves.toEqual({
      ok: false,
      error: { kind: 'unknown', status: 200, code: null },
    });
    expect(logged).toEqual([
      {
        name: 'api.invalid_response',
        data: { method: 'GET', route: '/v1/students', status: 200 },
      },
    ]);
    expect(JSON.stringify(logged)).not.toContain('Sofi');
  });

  it('passes client errors through unchanged', async () => {
    const error = classifyError(422, mockError('PIN_INCORRECT', { attemptsRemaining: 2 }));
    const { client } = fakeClient(() => ({ ok: false, error }));
    await expect(createM1Api(client).verifyGuardianPin(MOCK_IDS.device, '1234')).resolves.toEqual({
      ok: false,
      error: { kind: 'pinIncorrect', attemptsRemaining: 2 },
    });
  });

  it('accepts 204 for the PIN and revoke calls, and nothing else', async () => {
    const { client, requests } = fakeClient((request) =>
      request.method === 'DELETE' ? ok(null, 204) : ok({ unexpected: true }),
    );
    const api = createM1Api(client);
    await expect(api.revokeDevice(MOCK_IDS.device)).resolves.toEqual({ ok: true, data: null });
    await expect(api.setGuardianPin({ pin: '1234' })).resolves.toMatchObject({ ok: false });
    expect(requests[0]).toEqual({
      method: 'DELETE',
      path: `/v1/devices/${MOCK_IDS.device}`,
      auth: 'guardian',
    });
  });

  it('sends each call with its method, path, auth and headers', async () => {
    const { client, requests } = fakeClient(() => ok(null, 204));
    const api = createM1Api(client);
    await api.verifyGuardianPin(MOCK_IDS.device, '1234');
    await api.searchSchools('San José');
    await api.setStudentPin(MOCK_IDS.student, '5678');
    await api.startStudentSession({
      deviceId: MOCK_IDS.device,
      deviceSecret: mockPairDevice.deviceSecret,
      studentId: MOCK_IDS.student,
      pin: '5678',
    });
    await api.legalVersions();
    expect(
      requests.map(({ method, path, auth, query, headers }) => ({
        method,
        path,
        auth,
        query,
        headers,
      })),
    ).toEqual([
      {
        method: 'POST',
        path: '/v1/me/pin/verify',
        auth: 'guardian',
        query: undefined,
        headers: { 'X-Device-Id': MOCK_IDS.device },
      },
      {
        method: 'GET',
        path: '/v1/schools',
        auth: 'guardian',
        query: { q: 'San José' },
        headers: undefined,
      },
      {
        method: 'PUT',
        path: `/v1/students/${MOCK_IDS.student}/pin`,
        auth: 'guardian',
        query: undefined,
        headers: undefined,
      },
      {
        method: 'POST',
        path: '/v1/student-sessions',
        auth: 'none',
        query: undefined,
        headers: undefined,
      },
      {
        method: 'GET',
        path: '/v1/legal/versions',
        auth: 'none',
        query: undefined,
        headers: undefined,
      },
    ]);
  });

  it('encodes ids in paths', async () => {
    const { client, requests } = fakeClient(() => ok(mockStudent()));
    await createM1Api(client).getStudent('a/b?c');
    expect(requests[0]?.path).toBe('/v1/students/a%2Fb%3Fc');
  });
});
