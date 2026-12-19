import { createConsentsApi } from '@/features/consents/consents-api';
import { createDevicesApi } from '@/features/devices/devices-api';
import { createMeApi } from '@/features/guard/me-api';
import { createOnboardingApi } from '@/features/onboarding/onboarding-api';
import { createSetupApi } from '@/features/setup/setup-api';
import { createGuardianPinApi } from '@/features/student-mode/guardian-pin-api';
import { createStudentDeviceApi } from '@/features/student-mode/student-device-api';
import { createStudentModeApi } from '@/features/student-mode/student-mode-api';
import { createStudentSettingsApi, createStudentsApi } from '@/features/students/students-api';
import { createLogger } from '@/lib/logger';

import type { ApiClient, ApiRequest, ApiResult } from './client';
import type { ApiError } from './errors';
import { ApiFailure, createM1Api } from './m1';
import {
  MOCK_IDS,
  mockConsentState,
  mockDevice,
  mockGuardianMe,
  mockLegalDocuments,
  mockNewGuardianMe,
  mockPairDevice,
  mockSchools,
  mockStudent,
  mockStudentSession,
} from './mocks/m1';

/** The M1 API over a client that answers `respond`; requests are recorded. */
function m1With(respond: (request: ApiRequest) => ApiResult) {
  const requests: ApiRequest[] = [];
  const client: ApiClient = {
    request: async (request) => {
      requests.push(request);
      return respond(request);
    },
  };
  return {
    m1: createM1Api(
      client,
      createLogger(() => undefined),
    ),
    requests,
  };
}

const ok =
  (data: unknown, status = 200) =>
  (): ApiResult => ({ ok: true, status, data });
const fail = (error: ApiError) => (): ApiResult => ({ ok: false, error });
const offline = fail({ kind: 'offline' });
const MATH_ID = '6b2f0a4e-9c7d-4e8f-9a3b-1c2d3e4f5a07';
const PAIRING = { deviceId: MOCK_IDS.device, deviceSecret: mockPairDevice.deviceSecret };

describe('M01-R03 guard me', () => {
  it('maps GuardianMe to the guard snapshot', async () => {
    await expect(createMeApi(m1With(ok(mockGuardianMe())).m1).getGuardianMe()).resolves.toEqual({
      hasFamily: true,
      studentCount: 1,
    });
    await expect(createMeApi(m1With(ok(mockNewGuardianMe)).m1).getGuardianMe()).resolves.toEqual({
      hasFamily: false,
      studentCount: 0,
    });
  });

  it('rejects when /v1/me cannot load, so the guard shows retry', async () => {
    await expect(createMeApi(m1With(offline).m1).getGuardianMe()).rejects.toBeInstanceOf(
      ApiFailure,
    );
  });
});

describe('M01-R04 onboarding', () => {
  it('reads the legal documents and creates the family', async () => {
    const { m1, requests } = m1With((r) =>
      r.path === '/v1/legal/versions'
        ? ok({ documents: mockLegalDocuments })()
        : ok(mockGuardianMe(), 201)(),
    );
    const api = createOnboardingApi(m1);
    await expect(api.getLegalDocuments()).resolves.toEqual(mockLegalDocuments);
    const request = {
      familyName: 'Familia',
      timezone: 'America/Costa_Rica',
      consents: [{ type: 'terms', version: '2026-11', granted: true }] as const,
    };
    await expect(
      api.createFamily({ ...request, consents: [...request.consents] }),
    ).resolves.toEqual({
      ok: true,
    });
    expect(requests[1]).toMatchObject({ method: 'POST', path: '/v1/onboarding', auth: 'guardian' });
  });

  it.each([
    [{ kind: 'conflict', reason: 'profile_exists' }, 'alreadyCreated'],
    [{ kind: 'validation', details: [] }, 'validation'],
    [{ kind: 'offline' }, 'offline'],
    [{ kind: 'forbidden' }, 'unknown'],
  ] as const)('maps %j to %s', async (error, expected) => {
    const api = createOnboardingApi(m1With(fail(error)).m1);
    await expect(
      api.createFamily({ familyName: 'F', timezone: 'America/Costa_Rica', consents: [] }),
    ).resolves.toEqual({ ok: false, error: expected });
  });
});

describe('M01-R15 consents', () => {
  it('lists consents and students, and records a decision', async () => {
    const state = mockConsentState({ type: 'ai_processing', studentId: MOCK_IDS.student });
    const { m1 } = m1With((r) => {
      if (r.path === '/v1/consents' && r.method === 'GET') return ok({ consents: [state] })();
      if (r.path === '/v1/students') return ok({ students: [mockStudent()] })();
      return ok(state, 201)();
    });
    const api = createConsentsApi(m1);
    await expect(api.listConsents()).resolves.toEqual([state]);
    await expect(api.listStudents()).resolves.toEqual([
      { id: MOCK_IDS.student, displayName: 'Sofi' },
    ]);
    await expect(
      api.record({
        type: 'ai_processing',
        version: '2026-11',
        granted: true,
        studentId: MOCK_IDS.student,
      }),
    ).resolves.toEqual({ ok: true, state });
  });

  it('maps outdated_version to outdated', async () => {
    const api = createConsentsApi(
      m1With(
        fail({ kind: 'validation', details: [{ path: ['version'], code: 'outdated_version' }] }),
      ).m1,
    );
    await expect(api.record({ type: 'terms', version: '2026-10', granted: true })).resolves.toEqual(
      {
        ok: false,
        error: 'outdated',
      },
    );
  });
});

describe('M01-R15 devices', () => {
  it('lists and revokes', async () => {
    const { m1, requests } = m1With((r) =>
      r.method === 'GET' ? ok({ devices: [mockDevice()] })() : ok(null, 204)(),
    );
    const api = createDevicesApi(m1);
    await expect(api.list()).resolves.toEqual({ ok: true, devices: [mockDevice()] });
    await expect(api.revoke(MOCK_IDS.device)).resolves.toEqual({ ok: true });
    expect(requests[1]).toMatchObject({ method: 'DELETE', path: `/v1/devices/${MOCK_IDS.device}` });
    await expect(createDevicesApi(m1With(offline).m1).list()).resolves.toEqual({
      ok: false,
      error: 'offline',
    });
  });
});

describe('M01-R13 M01-R15 guardian PIN', () => {
  it.each([
    [
      { kind: 'pinIncorrect', attemptsRemaining: 3 },
      { ok: false, error: 'pinIncorrect', attemptsRemaining: 3 },
    ],
    [
      { kind: 'pinLocked', retryAfterSeconds: 900 },
      { ok: false, error: 'pinLocked' },
    ],
    [{ kind: 'deviceRevoked' }, { ok: false, error: 'deviceRevoked' }],
    [{ kind: 'unauthorized' }, { ok: false, error: 'sessionExpired' }],
    [{ kind: 'offline' }, { ok: false, error: 'offline' }],
  ] as const)('verify maps %j', async (error, expected) => {
    const api = createGuardianPinApi(m1With(fail(error)).m1);
    await expect(api.verify({ pin: '1234', deviceId: MOCK_IDS.device })).resolves.toEqual(expected);
  });

  it('verify sends the device id header and succeeds on ok', async () => {
    const { m1, requests } = m1With(ok({ ok: true }));
    await expect(
      createGuardianPinApi(m1).verify({ pin: '1234', deviceId: MOCK_IDS.device }),
    ).resolves.toEqual({ ok: true });
    expect(requests[0]?.headers).toEqual({ 'X-Device-Id': MOCK_IDS.device });
  });

  it('reset sends no current PIN and maps RECENT_AUTH_REQUIRED', async () => {
    const { m1, requests } = m1With(fail({ kind: 'recentAuthRequired' }));
    await expect(createGuardianPinApi(m1).reset('1234')).resolves.toEqual({
      ok: false,
      error: 'recentAuthRequired',
    });
    expect(requests[0]).toMatchObject({ method: 'PUT', path: '/v1/me/pin', body: { pin: '1234' } });
  });

  it('change maps a wrong current PIN and a lockout without details', async () => {
    await expect(
      createGuardianPinApi(
        m1With(fail({ kind: 'pinIncorrect', attemptsRemaining: null })).m1,
      ).change({ currentPin: '1111', pin: '2222' }),
    ).resolves.toEqual({ ok: false, error: 'pinIncorrect', attemptsRemaining: 0 });
    await expect(
      createGuardianPinApi(m1With(fail({ kind: 'pinLocked', retryAfterSeconds: null })).m1).change({
        currentPin: '1111',
        pin: '2222',
      }),
    ).resolves.toEqual({ ok: false, error: 'pinLocked', retryAfterSeconds: 900 });
  });
});

describe('M01-R09 M01-R10 student mode setup', () => {
  it('reads hasPin from /v1/me and pairs the device', async () => {
    const { m1 } = m1With((r) =>
      r.path === '/v1/me' ? ok(mockGuardianMe())() : ok(mockPairDevice, 201)(),
    );
    const api = createStudentModeApi(m1);
    await expect(api.hasGuardianPin()).resolves.toBe(true);
    await expect(api.pairDevice({ name: 'Tableta', platform: 'android' })).resolves.toEqual({
      ok: true,
      deviceId: mockPairDevice.deviceId,
      deviceSecret: mockPairDevice.deviceSecret,
    });
  });

  it('maps guardian_pin_missing to pinMissing', async () => {
    const api = createStudentModeApi(
      m1With(fail({ kind: 'conflict', reason: 'guardian_pin_missing' })).m1,
    );
    await expect(api.pairDevice({ name: 'Tableta', platform: 'web' })).resolves.toEqual({
      ok: false,
      error: 'pinMissing',
    });
  });
});

describe('M01-R11 M01-R12 student session start', () => {
  it('starts a session with the pairing and no Authorization', async () => {
    const { m1, requests } = m1With(ok(mockStudentSession(), 201));
    await expect(
      createStudentDeviceApi(m1).startSession({
        pairing: PAIRING,
        studentId: MOCK_IDS.student,
        pin: '1234',
      }),
    ).resolves.toEqual({ ok: true, session: mockStudentSession() });
    expect(requests[0]).toMatchObject({
      method: 'POST',
      path: '/v1/student-sessions',
      auth: 'none',
      body: { ...PAIRING, studentId: MOCK_IDS.student, pin: '1234' },
    });
  });

  it.each([
    [
      { kind: 'pinIncorrect', attemptsRemaining: 2 },
      { ok: false, error: 'pinIncorrect' },
    ],
    [
      { kind: 'pinLocked', retryAfterSeconds: 300 },
      { ok: false, error: 'pinLocked', retryAfterSeconds: 300 },
    ],
    [{ kind: 'deviceRevoked' }, { ok: false, error: 'deviceRevoked' }],
    [
      { kind: 'conflict', reason: 'student_pin_missing' },
      { ok: false, error: 'studentPinMissing' },
    ],
    [{ kind: 'offline' }, { ok: false, error: 'offline' }],
  ] as const)('maps %j (the student never sees attempts left)', async (error, expected) => {
    const api = createStudentDeviceApi(m1With(fail(error)).m1);
    await expect(
      api.startSession({ pairing: PAIRING, studentId: MOCK_IDS.student, pin: '1234' }),
    ).resolves.toEqual(expected);
  });
});

describe('M01-R07 setup checklist', () => {
  it('maps GuardianMe.setup, and nothing done before onboarding', async () => {
    await expect(createSetupApi(m1With(ok(mockGuardianMe())).m1).getStatus()).resolves.toEqual({
      availability: false,
      calendar: false,
      studentMode: true,
      notifications: false,
    });
    await expect(createSetupApi(m1With(ok(mockNewGuardianMe)).m1).getStatus()).resolves.toEqual({
      availability: false,
      calendar: false,
      studentMode: false,
      notifications: false,
    });
  });
});

describe('M01-R05 M01-R15 students', () => {
  it('searches schools and creates a student', async () => {
    const { m1, requests } = m1With((r) =>
      r.path === '/v1/schools' ? ok({ schools: mockSchools })() : ok(mockStudent(), 201)(),
    );
    const api = createStudentsApi(m1);
    await expect(api.search('Esc')).resolves.toEqual(mockSchools);
    await expect(
      api.createStudent({
        displayName: 'Sofi',
        birthDate: '2016-04-12',
        grade: 4,
        level: 'primary',
        schoolId: MOCK_IDS.school,
        primaryLanguage: 'es',
        interests: ['space'],
        preferences: { moreExamples: false, moreVisual: false, shortSessions: false },
        avatar: 'avatar-03',
        consents: [{ type: 'minor_profile', version: '2026-11', granted: true }],
        pin: '1234',
      }),
    ).resolves.toEqual({ ok: true, studentId: MOCK_IDS.student });
    expect(requests[0]?.query).toEqual({ q: 'Esc' });
  });

  it('M01-R05 BE-AUTH-14 lists the subject catalog for the chips, in both student forms', async () => {
    const catalog = {
      subjects: [
        { id: MATH_ID, code: 'math', nameEs: 'Matemáticas', nameEn: 'Math', isLanguage: false },
      ],
    };
    const { m1, requests } = m1With(ok(catalog));
    const expected = [{ id: MATH_ID, name: 'Matemáticas' }];
    await expect(createStudentsApi(m1).listSubjects()).resolves.toEqual(expected);
    await expect(createStudentSettingsApi(m1).listSubjects()).resolves.toEqual(expected);
    expect(requests[0]).toMatchObject({ method: 'GET', path: '/v1/subjects', auth: 'guardian' });
    // Unavailable catalog rejects, so the form hides the section instead of showing it empty.
    await expect(createStudentsApi(m1With(offline).m1).listSubjects()).rejects.toBeInstanceOf(
      ApiFailure,
    );
  });

  it('fills missing preferences, returns null on NOT_FOUND and rejects other reads', async () => {
    const { m1 } = m1With(ok(mockStudent({ preferences: { moreVisual: true } })));
    await expect(createStudentSettingsApi(m1).getStudent(MOCK_IDS.student)).resolves.toMatchObject({
      preferences: { moreExamples: false, moreVisual: true, shortSessions: false },
    });
    await expect(
      createStudentSettingsApi(m1With(fail({ kind: 'notFound' })).m1).getStudent(MOCK_IDS.student),
    ).resolves.toBeNull();
    await expect(
      createStudentSettingsApi(m1With(offline).m1).getStudent(MOCK_IDS.student),
    ).rejects.toBeInstanceOf(ApiFailure);
  });

  it('maps save errors', async () => {
    const api = createStudentSettingsApi(m1With(fail({ kind: 'validation', details: [] })).m1);
    await expect(api.updateStudent(MOCK_IDS.student, { grade: 5 })).resolves.toEqual({
      ok: false,
      error: 'validation',
    });
    await expect(
      createStudentSettingsApi(m1With(ok(null, 204)).m1).setStudentPin(MOCK_IDS.student, '1234'),
    ).resolves.toEqual({ ok: true });
  });
});
