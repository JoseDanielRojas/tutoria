import type { Href } from 'expo-router';

import type { BlockingError } from './blocking-errors';

/**
 * What the root guard knows about this device and user (M01-R03). Built from the stored device
 * secret, the guardian session and `GET /v1/me`.
 */
export type GuardState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'signedOut' }
  /** A device secret is stored: the device is in student mode (M01-R10, M01-R11). */
  | { status: 'studentDevice' }
  | { status: 'guardian'; me: GuardianSnapshot };

/**
 * The part of the guardian `GET /v1/me` (`GuardianMe` in `packages/contracts`, #8) the guard
 * reads. Task 1 maps the contract type to this.
 */
export interface GuardianSnapshot {
  hasFamily: boolean;
  studentCount: number;
}

export interface ResolveOptions {
  /** Development builds keep the shell's student preview reachable (`/student`). */
  devStudentPreview?: boolean;
}

const WELCOME: Href = '/welcome';
const FAMILY_STEP: Href = '/onboarding/family';
const STUDENT_STEP: Href = '/onboarding/student';
const GUARDIAN_HOME: Href = '/guardian';
const PICK_PROFILE: Href = '/student/pick-profile';

const AUTH_ROUTES = ['/welcome', '/sign-in', '/sign-up', '/callback'];
/** Before the family exists: family step, then account consents (which create it). */
const FAMILY_STEPS = ['/onboarding/family', '/onboarding/consents'];
const DONE = '/onboarding/done';
/** Shown after `DEVICE_REVOKED` cleared the device secret (M01-R14), whatever the session. */
const UNLINKED = '/student/unlinked';
/** A student whose request needs a consent the guardian has not given (M01-R16). */
const BLOCKED = '/student/blocked';
/** Where the guardian reviews consents (Ajustes, M01-R15). */
const CONSENTS = '/guardian/settings/consents';
/** The exit flow's full sign-in (M01-R13): a magic link or a web OAuth redirect lands on it. */
const CALLBACK = '/callback';
/** The exit flow's sign-in; also reached from guardian mode on `RECENT_AUTH_REQUIRED`. */
const REAUTH = '/student/reauth';

function under(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Where the app must go from `pathname`, or `null` to stay. Pure: the root layout applies it.
 *
 * 1. Device in student mode → student area only (`/student/pick-profile`); guardian mode needs
 *    `student/exit` first (M01-R13). `/callback` stays open for the exit flow's sign-in.
 * 2. No session → auth screens (`/welcome`).
 * 3. Guardian without family → family step; family without students → student step (M01-R03).
 * 4. Otherwise the guardian home; auth and onboarding screens send the guardian there.
 *
 * The unlinked state (`/student/unlinked`) stays reachable once the device secret is gone.
 */
export function resolveRoute(
  state: GuardState,
  pathname: string,
  options: ResolveOptions = {},
): Href | null {
  const stay = (allowed: boolean, target: Href) => (allowed ? null : target);

  switch (state.status) {
    case 'loading':
    case 'error':
      return null;

    case 'studentDevice':
      if (pathname === CALLBACK) return null;
      return stay(
        under(pathname, '/student') && pathname !== '/student/setup-guardian-pin',
        PICK_PROFILE,
      );

    case 'signedOut':
      if (pathname === UNLINKED) return null;
      if (options.devStudentPreview && under(pathname, '/student')) return null;
      return stay(AUTH_ROUTES.includes(pathname), WELCOME);

    case 'guardian': {
      if (pathname === UNLINKED) return null;
      const { hasFamily, studentCount } = state.me;
      if (!hasFamily) return stay(FAMILY_STEPS.includes(pathname), FAMILY_STEP);
      // The done screen opens right after the first student is created, before `refresh()`
      // reports it, so it is allowed with no students yet. Without a just-created student (a
      // direct visit or a reload) the screen itself sends the guardian to the student step.
      if (studentCount === 0) {
        return stay(pathname === STUDENT_STEP || pathname === DONE, STUDENT_STEP);
      }
      if (pathname === DONE || under(pathname, '/guardian')) return null;
      // Student mode starts (or locks again) from the guardian (task 9, M01-R13); a new guardian
      // PIN may need a fresh sign-in; the shell preview stays in development.
      if (pathname === '/student/setup-guardian-pin' || pathname === REAUTH) return null;
      if (options.devStudentPreview && under(pathname, '/student')) return null;
      return GUARDIAN_HOME;
    }
  }
}

/**
 * Where a blocking API error takes the app (M01-R14, M01-R16), or `null` to stay:
 * - `DEVICE_REVOKED` → the unlinked state, whoever is signed in;
 * - `STUDENT_SIGNED_OUT` → the profile picker, on a device in student mode;
 * - `CONSENT_REQUIRED` → a device in student mode shows the friendly blocked state; the guardian
 *   goes to the missing consent (the consent and, when it is per student, the student id).
 */
export function blockingErrorRoute(error: BlockingError, state: GuardState): Href | null {
  if (error.code === 'DEVICE_REVOKED') return UNLINKED;
  if (error.code === 'STUDENT_SIGNED_OUT') {
    return state.status === 'studentDevice' ? PICK_PROFILE : null;
  }
  switch (state.status) {
    case 'studentDevice':
      return BLOCKED;
    case 'guardian':
      return {
        pathname: CONSENTS,
        params: {
          consent: error.consent,
          ...(error.studentId ? { studentId: error.studentId } : {}),
        },
      };
    default:
      return null;
  }
}
