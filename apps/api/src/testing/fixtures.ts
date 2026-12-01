// Integration-test fixtures that go through the real API.
import { GuardianMe, Student } from '@tutoria/contracts';
import { signStudentToken } from '../lib/auth/student-token.ts';
import type { Harness } from './harness.ts';

export const ACCOUNT_CONSENTS = [
  { type: 'terms', version: '1.0', granted: true },
  { type: 'privacy_policy', version: '1.0', granted: true },
] as const;

export const STUDENT_CONSENTS = [
  { type: 'minor_profile', version: '1.0', granted: true },
  { type: 'ai_processing', version: '1.0', granted: true },
] as const;

export interface OnboardedFamily {
  userId: string;
  token: string;
  me: GuardianMe;
  familyId: string;
  profileId: string;
}

export async function onboardFamily(
  h: Harness,
  familyName = 'Familia Test',
): Promise<OnboardedFamily> {
  const user = await h.newUser();
  const res = await h.request('POST', '/v1/onboarding', {
    token: user.token,
    body: { familyName, timezone: 'America/Costa_Rica', consents: ACCOUNT_CONSENTS },
  });
  if (res.status !== 201) throw new Error(`onboarding failed: ${res.status}`);
  const me = GuardianMe.parse(res.body);
  if (!me.family || !me.profile) throw new Error('onboarding returned no family');
  return {
    userId: user.id,
    token: user.token,
    me,
    familyId: me.family.id,
    profileId: me.profile.id,
  };
}

export const studentBody = (overrides: Record<string, unknown> = {}) => ({
  displayName: 'Sofía',
  birthDate: '2016-03-01',
  grade: 4,
  level: 'primary',
  avatar: 'avatar-03',
  interests: ['fútbol'],
  preferences: { moreVisual: true },
  consents: STUDENT_CONSENTS,
  ...overrides,
});

export async function createStudent(
  h: Harness,
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<Student> {
  const res = await h.request('POST', '/v1/students', { token, body: studentBody(overrides) });
  if (res.status !== 201) throw new Error(`create student failed: ${res.status}`);
  return Student.parse(res.body);
}

/** Student access token on a fresh device row (bypasses the PIN flow, for authz tests). */
export async function studentTokenFor(
  h: Harness,
  fam: OnboardedFamily,
  studentId: string,
): Promise<{ token: string; deviceId: string }> {
  const device = await h.db
    .insertInto('devices')
    .values({
      family_id: fam.familyId,
      paired_by: fam.profileId,
      name: 'Fixture',
      platform: 'web',
      refresh_token_hash: 'fixture',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  const { token } = await signStudentToken(
    h.api.auth.studentKeys,
    { studentId, familyId: fam.familyId, deviceId: device.id },
    new Date(h.clock.now),
  );
  return { token, deviceId: device.id };
}
