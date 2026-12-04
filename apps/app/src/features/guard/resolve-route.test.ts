import { blockingErrorRoute, resolveRoute, type GuardState } from './resolve-route';

const guardian = (hasFamily: boolean, studentCount: number): GuardState => ({
  status: 'guardian',
  me: { hasFamily, studentCount },
});

describe('M01-R03 root route guard decisions', () => {
  it('M01-R03 waits while loading or after an error (no redirect)', () => {
    expect(resolveRoute({ status: 'loading' }, '/guardian')).toBeNull();
    expect(resolveRoute({ status: 'error' }, '/guardian')).toBeNull();
  });

  it('M01-R03 a signed-out user only reaches the auth screens', () => {
    const out: GuardState = { status: 'signedOut' };
    for (const path of ['/welcome', '/sign-in', '/sign-up', '/callback']) {
      expect(resolveRoute(out, path)).toBeNull();
    }
    expect(resolveRoute(out, '/')).toBe('/welcome');
    expect(resolveRoute(out, '/guardian')).toBe('/welcome');
    expect(resolveRoute(out, '/onboarding/family')).toBe('/welcome');
    expect(resolveRoute(out, '/student')).toBe('/welcome');
  });

  it('M01-R03 a guardian without a family resumes at the family step', () => {
    expect(resolveRoute(guardian(false, 0), '/sign-in')).toBe('/onboarding/family');
    expect(resolveRoute(guardian(false, 0), '/guardian')).toBe('/onboarding/family');
    expect(resolveRoute(guardian(false, 0), '/onboarding/family')).toBeNull();
    expect(resolveRoute(guardian(false, 0), '/onboarding/consents')).toBeNull();
    expect(resolveRoute(guardian(false, 0), '/onboarding/student')).toBe('/onboarding/family');
  });

  it('M01-AC02 a family without students resumes at the student step', () => {
    expect(resolveRoute(guardian(true, 0), '/')).toBe('/onboarding/student');
    expect(resolveRoute(guardian(true, 0), '/onboarding/family')).toBe('/onboarding/student');
    expect(resolveRoute(guardian(true, 0), '/guardian')).toBe('/onboarding/student');
    expect(resolveRoute(guardian(true, 0), '/onboarding/student')).toBeNull();
  });

  it('M01-R06 the done screen may open before the new student shows up in GET /v1/me', () => {
    expect(resolveRoute(guardian(true, 0), '/onboarding/done')).toBeNull();
  });

  it('M01-R03 a finished onboarding goes to the guardian home', () => {
    const done = guardian(true, 2);
    expect(resolveRoute(done, '/')).toBe('/guardian');
    expect(resolveRoute(done, '/welcome')).toBe('/guardian');
    expect(resolveRoute(done, '/onboarding/student')).toBe('/guardian');
    expect(resolveRoute(done, '/onboarding/done')).toBeNull();
    expect(resolveRoute(done, '/guardian/settings')).toBeNull();
    expect(resolveRoute(done, '/student/setup-guardian-pin')).toBeNull();
    expect(resolveRoute(done, '/student')).toBe('/guardian');
  });

  it('M01-R14 a device in student mode stays in the student area', () => {
    const device: GuardState = { status: 'studentDevice' };
    expect(resolveRoute(device, '/')).toBe('/student/pick-profile');
    expect(resolveRoute(device, '/guardian')).toBe('/student/pick-profile');
    expect(resolveRoute(device, '/welcome')).toBe('/student/pick-profile');
    expect(resolveRoute(device, '/student/pick-profile')).toBeNull();
    expect(resolveRoute(device, '/student/plan')).toBeNull();
    expect(resolveRoute(device, '/student/setup-guardian-pin')).toBe('/student/pick-profile');
  });

  it('M01-R13 the exit flow can sign in again while the device is in student mode', () => {
    const device: GuardState = { status: 'studentDevice' };
    expect(resolveRoute(device, '/student/exit')).toBeNull();
    expect(resolveRoute(device, '/student/reauth')).toBeNull();
    // A magic link or a web OAuth redirect comes back here.
    expect(resolveRoute(device, '/callback')).toBeNull();
    expect(resolveRoute(device, '/sign-in')).toBe('/student/pick-profile');
  });

  it('M01-R13 an unlocked guardian can sign in again for a new PIN', () => {
    expect(resolveRoute(guardian(true, 2), '/student/reauth')).toBeNull();
    expect(resolveRoute(guardian(true, 2), '/guardian/settings/guardian-pin')).toBeNull();
    expect(resolveRoute(guardian(true, 2), '/student/exit')).toBe('/guardian');
  });

  it('M01-R14 the unlinked state stays open after DEVICE_REVOKED cleared the secret', () => {
    expect(resolveRoute({ status: 'signedOut' }, '/student/unlinked')).toBeNull();
    expect(resolveRoute(guardian(true, 2), '/student/unlinked')).toBeNull();
    expect(resolveRoute(guardian(false, 0), '/student/unlinked')).toBeNull();
    expect(resolveRoute({ status: 'signedOut' }, '/student/pin')).toBe('/welcome');
  });

  it('keeps the shell student preview in development builds only', () => {
    expect(
      resolveRoute({ status: 'signedOut' }, '/student', { devStudentPreview: true }),
    ).toBeNull();
    expect(resolveRoute(guardian(true, 1), '/student', { devStudentPreview: true })).toBeNull();
    expect(resolveRoute({ status: 'signedOut' }, '/student')).toBe('/welcome');
  });
});

describe('M01-R14 M01-R16 blocking API errors', () => {
  const student: GuardState = { status: 'studentDevice' };
  const aiConsent = {
    code: 'CONSENT_REQUIRED',
    consent: 'ai_processing',
    studentId: 's1',
  } as const;

  it('M01-R14 DEVICE_REVOKED shows the unlinked state, whoever is signed in', () => {
    for (const state of [student, guardian(true, 2), { status: 'signedOut' } as const]) {
      expect(blockingErrorRoute({ code: 'DEVICE_REVOKED' }, state)).toBe('/student/unlinked');
    }
  });

  it('M01-R20 a student session that cannot be refreshed goes back to the picker', () => {
    expect(blockingErrorRoute({ code: 'STUDENT_SIGNED_OUT' }, student)).toBe(
      '/student/pick-profile',
    );
    // Guardian mode on the same device keeps its own session.
    expect(blockingErrorRoute({ code: 'STUDENT_SIGNED_OUT' }, guardian(true, 1))).toBeNull();
  });

  it('M01-AC10 CONSENT_REQUIRED shows the student the friendly blocked state', () => {
    expect(blockingErrorRoute(aiConsent, student)).toBe('/student/blocked');
    expect(resolveRoute(student, '/student/blocked')).toBeNull();
  });

  it('M01-AC10 CONSENT_REQUIRED takes the guardian to that consent', () => {
    expect(blockingErrorRoute(aiConsent, guardian(true, 1))).toEqual({
      pathname: '/guardian/settings/consents',
      params: { consent: 'ai_processing', studentId: 's1' },
    });
    expect(
      blockingErrorRoute(
        { code: 'CONSENT_REQUIRED', consent: 'terms', studentId: null },
        guardian(true, 1),
      ),
    ).toEqual({ pathname: '/guardian/settings/consents', params: { consent: 'terms' } });
  });

  it('M01-R16 the blocked state is for students only', () => {
    expect(resolveRoute(guardian(true, 1), '/student/blocked')).toBe('/guardian');
    expect(resolveRoute({ status: 'signedOut' }, '/student/blocked')).toBe('/welcome');
  });

  it('M01-R16 CONSENT_REQUIRED without a known mode stays put', () => {
    for (const state of [
      { status: 'loading' },
      { status: 'error' },
      { status: 'signedOut' },
    ] as const) {
      expect(blockingErrorRoute(aiConsent, state)).toBeNull();
    }
  });
});
