import type {
  ConsentState,
  Device,
  ErrorResponse,
  GuardianMe,
  LegalDocument,
  PairDeviceResponse,
  SchoolSummary,
  Student,
  StudentSessionResponse,
} from '@tutoria/contracts';

/**
 * M1 response fixtures for tests and the mock API (M01-R20). `m1.test.ts` parses each of them with
 * its contract schema, so a contract change that breaks them fails there first. Names are
 * invented first names only (DB-31).
 */
export const MOCK_IDS = {
  guardian: '0b6f4a8e-3c1d-4e2f-9a7b-5c6d7e8f9a01',
  family: '1c7a5b9f-4d2e-4f3a-8b8c-6d7e8f9a0b02',
  student: '2d8b6c0a-5e3f-4a4b-9c9d-7e8f9a0b1c03',
  secondStudent: '3e9c7d1b-6f4a-4b5c-8d0e-8f9a0b1c2d04',
  device: '4f0d8e2c-7a5b-4c6d-9e1f-9a0b1c2d3e05',
  school: '5a1e9f3d-8b6c-4d7e-8f2a-0b1c2d3e4f06',
} as const;

const AT = '2026-12-01T15:00:00.000Z';

export const mockLegalDocuments: LegalDocument[] = [
  { type: 'terms', version: '2026-11', url: 'https://tutoria.test/legal/terms' },
  { type: 'privacy_policy', version: '2026-11', url: 'https://tutoria.test/legal/privacy' },
  { type: 'minor_profile', version: '2026-11', url: 'https://tutoria.test/legal/minor-profile' },
  { type: 'ai_processing', version: '2026-11', url: 'https://tutoria.test/legal/ai' },
];

export function mockStudent(overrides: Partial<Student> = {}): Student {
  return {
    id: MOCK_IDS.student,
    displayName: 'Sofi',
    birthDate: '2016-04-12',
    grade: 4,
    level: 'primary',
    schoolId: MOCK_IDS.school,
    schoolName: null,
    primaryLanguage: 'es',
    interests: ['space', 'animals'],
    interestOther: null,
    preferences: { moreExamples: true },
    avatar: 'avatar-03',
    weeklyGoalMinutes: null,
    subjectIds: [],
    hasPin: true,
    createdAt: AT,
    ...overrides,
  };
}

export function mockGuardianMe(overrides: Partial<GuardianMe> = {}): GuardianMe {
  return {
    kind: 'guardian',
    profile: {
      id: MOCK_IDS.guardian,
      displayName: 'Ana',
      email: 'ana@tutoria.test',
      locale: 'es-CR',
      isFamilyOwner: true,
      hasPin: true,
    },
    family: {
      id: MOCK_IDS.family,
      name: 'Familia de prueba',
      countryCode: 'CR',
      timezone: 'America/Costa_Rica',
      locale: 'es-CR',
      quietHoursStart: '21:00',
      quietHoursEnd: '07:00',
    },
    students: [mockStudent()],
    pendingConsents: [],
    setup: { availability: false, calendar: false, studentModeDevice: true, notifications: false },
    ...overrides,
  };
}

/** `GET /v1/me` right after sign-up: no profile, family or setup yet (M01-R03). */
export const mockNewGuardianMe: GuardianMe = {
  kind: 'guardian',
  profile: null,
  family: null,
  students: [],
  pendingConsents: [],
  setup: null,
};

export function mockConsentState(overrides: Partial<ConsentState> = {}): ConsentState {
  return {
    type: 'terms',
    studentId: null,
    version: '2026-11',
    granted: true,
    decidedAt: AT,
    currentVersion: '2026-11',
    ...overrides,
  };
}

export function mockDevice(overrides: Partial<Device> = {}): Device {
  return {
    id: MOCK_IDS.device,
    name: 'Tableta de la sala',
    platform: 'android',
    createdAt: AT,
    lastSeenAt: null,
    revokedAt: null,
    ...overrides,
  };
}

export const mockPairDevice: PairDeviceResponse = {
  deviceId: MOCK_IDS.device,
  deviceSecret: 'device-secret-'.padEnd(48, 'x'),
  students: [{ id: MOCK_IDS.student, displayName: 'Sofi', avatar: 'avatar-03' }],
};

export function mockStudentSession(n = 1): StudentSessionResponse {
  return {
    accessToken: `student-access-${n}`,
    accessTokenExpiresAt: '2026-12-03T12:15:00.000Z',
    refreshToken: `student-refresh-${n}-`.padEnd(48, 'x'),
    refreshTokenExpiresAt: '2027-01-03T12:00:00.000Z',
    studentId: MOCK_IDS.student,
  };
}

export const mockSchools: SchoolSummary[] = [{ id: MOCK_IDS.school, name: 'Escuela de prueba' }];

/** An error body as the API sends it (BE-X-04). */
export function mockError(code: ErrorResponse['error']['code'], details?: unknown): ErrorResponse {
  return { error: { code, message: code, ...(details === undefined ? {} : { details }) } };
}
