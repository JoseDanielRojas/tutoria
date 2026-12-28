import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ErrorCode, PinIncorrectDetails, PinLockedDetails, RateLimitedDetails } from '../errors.ts';
import {
  AVATAR_IDS,
  INTEREST_IDS,
  ConsentList,
  ConsentRequest,
  CreateStudentRequest,
  DeviceList,
  DeviceStudent,
  GuardianMe,
  GuardianPinRequest,
  GuardianPinVerify,
  GuardianPinVerifyResponse,
  LegalVersions,
  MeResponse,
  OnboardingRequest,
  OnboardingResponse,
  PairDeviceRequest,
  PairDeviceResponse,
  PendingConsent,
  SchoolSearchQuery,
  SchoolSearchResponse,
  SubjectCatalogResponse,
  Student,
  StudentFamily,
  StudentList,
  StudentMe,
  StudentPinRequest,
  StudentRefreshRequest,
  StudentSessionRequest,
  StudentSessionResponse,
  UpdateStudentRequest,
} from './index.ts';

/** Every property name reachable in a schema's JSON Schema (objects, arrays, unions). */
function propertyNames(schema: z.ZodType): string[] {
  const names: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (node === null || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key === 'properties' && value !== null && typeof value === 'object') {
        names.push(...Object.keys(value));
      }
      walk(value);
    }
  };
  walk(z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }));
  return names;
}

const SENSITIVE = /pin(?!g)|hash|secret|password|token|key/i;
/** `hasPin` is a boolean flag, not the PIN. */
const isSensitive = (name: string): boolean => name !== 'hasPin' && SENSITIVE.test(name);

const student = {
  id: '5a100000-0000-0000-0000-000000000000',
  displayName: 'Sofía',
  birthDate: '2016-03-01',
  grade: 4,
  level: 'primary',
  schoolId: null,
  schoolName: 'Escuela Los Ángeles',
  primaryLanguage: 'es',
  interests: ['soccer'],
  interestOther: null,
  preferences: { moreVisual: true },
  avatar: 'avatar-03',
  weeklyGoalMinutes: null,
  subjectIds: [],
  hasPin: true,
  createdAt: '2026-12-01T12:00:00.000Z',
};

describe('M1 contracts (FE task 0a, BE-AUTH-01..12)', () => {
  it('BE-AUTH-12 no schema sent to a student carries PIN hashes or secrets', () => {
    // The walker sees nested properties (guards against a vacuous pass).
    expect(propertyNames(StudentMe)).toEqual(expect.arrayContaining(['hasPin', 'avatar']));
    expect(propertyNames(StudentSessionResponse).filter(isSensitive)).toContain('refreshToken');
    for (const schema of [StudentMe, Student, StudentFamily, PendingConsent, DeviceStudent]) {
      expect(propertyNames(schema).filter(isSensitive)).toEqual([]);
    }
  });

  it('BE-AUTH-12 responses never carry PIN hashes; secrets only where the flow needs them', () => {
    const responses = {
      MeResponse,
      OnboardingResponse,
      StudentList,
      DeviceList,
      ConsentList,
      LegalVersions,
      GuardianPinVerifyResponse,
      PairDeviceResponse,
      StudentSessionResponse,
    };
    const allowed: Record<string, string[]> = {
      PairDeviceResponse: ['deviceSecret'],
      StudentSessionResponse: [
        'accessToken',
        'refreshToken',
        'refreshTokenExpiresAt',
        'accessTokenExpiresAt',
      ],
    };
    for (const [name, schema] of Object.entries(responses)) {
      const leaked = propertyNames(schema)
        .filter(isSensitive)
        .filter((p) => !(allowed[name] ?? []).includes(p));
      expect(leaked, name).toEqual([]);
      expect(
        propertyNames(schema).filter((p) => /hash/i.test(p)),
        name,
      ).toEqual([]);
    }
  });

  it('BE-AUTH-02 AVATAR_IDS has 12 placeholder ids and CreateStudentRequest rejects others', () => {
    expect(AVATAR_IDS).toHaveLength(12);
    expect(AVATAR_IDS[0]).toBe('avatar-01');
    expect(AVATAR_IDS[11]).toBe('avatar-12');
    const body = {
      displayName: 'Sofía',
      birthDate: '2016-03-01',
      grade: 4,
      level: 'primary',
      avatar: 'avatar-07',
      interests: ['space'],
      consents: [{ type: 'minor_profile', version: '1.0', granted: true }],
    };
    expect(CreateStudentRequest.safeParse(body).success).toBe(true);
    expect(CreateStudentRequest.safeParse({ ...body, avatar: 'photo.jpg' }).success).toBe(false);
    expect(CreateStudentRequest.safeParse({ ...body, nationalId: '1-234' }).success).toBe(false);
  });

  it('BE-AUTH-02 M01-R05 INTEREST_IDS has the 12 reviewed ids in order', () => {
    expect(INTEREST_IDS).toEqual([
      'soccer',
      'animals',
      'space',
      'dinosaurs',
      'music',
      'art',
      'video-games',
      'cooking',
      'nature',
      'robots',
      'dance',
      'superheroes',
    ]);
  });

  it('BE-AUTH-02 M01-R05 CreateStudentRequest takes 1-3 distinct interest ids and interestOther', () => {
    const body = {
      displayName: 'Sofía',
      birthDate: '2016-03-01',
      grade: 4,
      level: 'primary',
      avatar: 'avatar-07',
      consents: [{ type: 'minor_profile', version: '1.0', granted: true }],
    };
    const ok = (v: object): boolean => CreateStudentRequest.safeParse({ ...body, ...v }).success;
    expect(ok({ interests: ['soccer'] })).toBe(true);
    expect(ok({ interests: ['soccer', 'space', 'video-games'] })).toBe(true);
    expect(ok({})).toBe(false);
    expect(ok({ interests: [] })).toBe(false);
    expect(ok({ interests: ['soccer', 'space', 'art', 'dance'] })).toBe(false);
    expect(ok({ interests: ['soccer', 'soccer'] })).toBe(false);
    expect(ok({ interests: ['fútbol'] })).toBe(false);
    const parsed = CreateStudentRequest.parse({
      ...body,
      interests: ['robots'],
      interestOther: '  volcanes  ',
    });
    expect(parsed.interestOther).toBe('volcanes');
    expect(ok({ interests: ['robots'], interestOther: '   ' })).toBe(false);
    expect(ok({ interests: ['robots'], interestOther: 'x'.repeat(41) })).toBe(false);
  });

  it('BE-AUTH-02 M01-R05 UpdateStudentRequest applies the interest rules only when sent', () => {
    expect(UpdateStudentRequest.safeParse({ grade: 5 }).success).toBe(true);
    expect(UpdateStudentRequest.safeParse({ interests: ['music'] }).success).toBe(true);
    expect(UpdateStudentRequest.safeParse({ interests: [] }).success).toBe(false);
    expect(UpdateStudentRequest.safeParse({ interests: ['art', 'art'] }).success).toBe(false);
    expect(UpdateStudentRequest.safeParse({ interestOther: null }).success).toBe(true);
    expect(Student.safeParse({ ...student, interests: ['unknown'] }).success).toBe(false);
  });

  it('BE-AUTH-02 CreateStudentRequest takes an optional PIN', () => {
    const body = {
      displayName: 'Sofía',
      birthDate: '2016-03-01',
      grade: 4,
      level: 'primary',
      avatar: 'avatar-07',
      interests: ['space'],
      consents: [{ type: 'minor_profile', version: '1.0', granted: true }],
    };
    expect(CreateStudentRequest.safeParse({ ...body, pin: '2468' }).success).toBe(true);
    expect(CreateStudentRequest.safeParse({ ...body, pin: '12' }).success).toBe(false);
  });

  it('BE-AUTH-02 BE-AUTH-13 schoolId and schoolName are alternatives', () => {
    const body = {
      displayName: 'Sofía',
      birthDate: '2016-03-01',
      grade: 4,
      level: 'primary',
      avatar: 'avatar-07',
      interests: ['space'],
      consents: [{ type: 'minor_profile', version: '1.0', granted: true }],
    };
    expect(CreateStudentRequest.safeParse({ ...body, schoolId: student.id }).success).toBe(true);
    expect(CreateStudentRequest.safeParse({ ...body, schoolName: 'Escuela X' }).success).toBe(true);
    expect(
      CreateStudentRequest.safeParse({ ...body, schoolId: student.id, schoolName: 'Escuela X' })
        .success,
    ).toBe(false);
    expect(CreateStudentRequest.safeParse({ ...body, schoolName: 'x'.repeat(121) }).success).toBe(
      false,
    );
    expect(
      UpdateStudentRequest.safeParse({ schoolName: 'Escuela X', schoolId: null }).success,
    ).toBe(true);
    expect(
      UpdateStudentRequest.safeParse({ schoolName: 'Escuela X', schoolId: student.id }).success,
    ).toBe(false);
  });

  it('BE-AUTH-13 school search query and response', () => {
    expect(SchoolSearchQuery.parse({ q: '  liceo ' })).toEqual({ q: 'liceo' });
    expect(SchoolSearchQuery.safeParse({ q: 'l' }).success).toBe(false);
    expect(SchoolSearchQuery.safeParse({}).success).toBe(false);
    const res = { schools: [{ id: student.id, name: 'Liceo de Heredia' }] };
    expect(SchoolSearchResponse.parse(res)).toEqual(res);
  });

  it('BE-AUTH-14 subject catalog response', () => {
    const subject = { id: student.id, code: 'math', nameEs: 'Matemáticas', nameEn: 'Math' };
    const res = { subjects: [{ ...subject, isLanguage: false }] };
    expect(SubjectCatalogResponse.parse(res)).toEqual(res);
    expect(SubjectCatalogResponse.safeParse({ subjects: [subject] }).success).toBe(false);
  });

  it('BE-AUTH-07 locale is an enum matching packages/i18n and the DB default', () => {
    const family = { id: student.id, name: 'Familia', timezone: 'America/Costa_Rica' };
    expect(StudentFamily.safeParse({ ...family, locale: 'es-CR' }).success).toBe(true);
    expect(StudentFamily.safeParse({ ...family, locale: 'en' }).success).toBe(true);
    expect(StudentFamily.safeParse({ ...family, locale: 'fr' }).success).toBe(false);
  });

  it('BE-AUTH-03 BE-AUTH-09 PINs are 4-6 digits', () => {
    for (const pin of ['1234', '123456']) {
      expect(StudentPinRequest.safeParse({ pin }).success).toBe(true);
      expect(GuardianPinVerify.safeParse({ pin }).success).toBe(true);
    }
    for (const pin of ['123', '1234567', '12a4', ' 1234', 1234]) {
      expect(StudentPinRequest.safeParse({ pin }).success).toBe(false);
    }
    expect(GuardianPinRequest.safeParse({ pin: '1234', currentPin: '9876' }).success).toBe(true);
  });

  it('BE-AUTH-01 OnboardingRequest validates timezone and consents', () => {
    const body = {
      familyName: 'Familia Rojas',
      timezone: 'America/Costa_Rica',
      consents: [
        { type: 'terms', version: '1.0', granted: true },
        { type: 'privacy_policy', version: '1.0', granted: true },
      ],
    };
    expect(OnboardingRequest.safeParse(body).success).toBe(true);
    expect(OnboardingRequest.safeParse({ ...body, timezone: 'Mars/Olympus' }).success).toBe(false);
    expect(OnboardingRequest.safeParse({ ...body, consents: [] }).success).toBe(false);
  });

  it('BE-AUTH-07 MeResponse accepts the no-profile guardian and the student shapes', () => {
    const noProfile = {
      kind: 'guardian',
      profile: null,
      family: null,
      students: [],
      pendingConsents: [],
      setup: null,
    };
    expect(GuardianMe.parse(noProfile)).toEqual(noProfile);
    expect(MeResponse.parse(noProfile).kind).toBe('guardian');
    const studentMe = {
      kind: 'student',
      student,
      family: { id: student.id, name: 'Familia', timezone: 'America/Costa_Rica', locale: 'es-CR' },
      pendingConsents: [
        { type: 'ai_processing', studentId: student.id, currentVersion: '1.0', reason: 'revoked' },
      ],
    };
    expect(MeResponse.parse(studentMe).kind).toBe('student');
  });

  it('BE-AUTH-04 BE-AUTH-05 BE-AUTH-06 device and session schemas', () => {
    expect(PairDeviceRequest.safeParse({ name: 'Tablet', platform: 'ios' }).success).toBe(true);
    expect(PairDeviceRequest.safeParse({ name: 'Tablet', platform: 'symbian' }).success).toBe(
      false,
    );
    const secret = 'x'.repeat(43);
    expect(
      StudentSessionRequest.safeParse({
        deviceId: student.id,
        deviceSecret: secret,
        studentId: student.id,
        pin: '1234',
      }).success,
    ).toBe(true);
    expect(StudentRefreshRequest.safeParse({ refreshToken: 'short' }).success).toBe(false);
  });

  it('BE-AUTH-08 ConsentRequest and UpdateStudentRequest are strict', () => {
    expect(
      ConsentRequest.safeParse({
        type: 'ai_processing',
        version: '1.0',
        granted: false,
        studentId: student.id,
      }).success,
    ).toBe(true);
    expect(UpdateStudentRequest.safeParse({}).success).toBe(false);
    expect(UpdateStudentRequest.safeParse({ pinHash: 'x' }).success).toBe(false);
  });

  it('BE-X-04 error codes for M1 and PIN_LOCKED details', () => {
    for (const code of ['PIN_LOCKED', 'DEVICE_REVOKED', 'RECENT_AUTH_REQUIRED', 'CONFLICT']) {
      expect(ErrorCode.options).toContain(code);
    }
    expect(PinLockedDetails.parse({ retryAfterSeconds: 900 })).toEqual({ retryAfterSeconds: 900 });
    expect(PinLockedDetails.safeParse({}).success).toBe(false);
  });

  it('BE-AUTH-05 BE-AUTH-09 BE-AUTH-10 PIN_INCORRECT and RATE_LIMITED details', () => {
    expect(ErrorCode.options).toContain('PIN_INCORRECT');
    expect(PinIncorrectDetails.parse({ attemptsRemaining: 0 })).toEqual({ attemptsRemaining: 0 });
    expect(PinIncorrectDetails.safeParse({ attemptsRemaining: -1 }).success).toBe(false);
    expect(RateLimitedDetails.parse({ retryAfterSeconds: 30 })).toEqual({ retryAfterSeconds: 30 });
    expect(RateLimitedDetails.safeParse({}).success).toBe(false);
  });
});
