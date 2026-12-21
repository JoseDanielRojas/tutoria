import type { UserClaims } from '@tutoria/db';

/**
 * Who is calling, resolved from the bearer token [BE-X-02, BE-X-03]. `claims` is what
 * `withUserContext` hands to Postgres RLS.
 */
export type AuthContext =
  | {
      kind: 'guardian';
      claims: UserClaims;
      authUserId: string;
      profileId: string;
      familyId: string;
      /** Last real sign-in, epoch seconds (BE-AUTH-09 recent auth). */
      signedInAt: number;
    }
  | {
      /** Verified Supabase user without a profile yet (before `POST /v1/onboarding`). */
      kind: 'new_guardian';
      authUserId: string;
      email: string | null;
      metadataName: string | null;
      signedInAt: number;
    }
  | {
      kind: 'student';
      claims: UserClaims;
      studentId: string;
      familyId: string;
      deviceId: string;
    }
  | {
      kind: 'admin';
      claims: UserClaims;
      authUserId: string;
      profileId: string;
    };

export type GuardianAuth = Extract<AuthContext, { kind: 'guardian' }>;
export type NewGuardianAuth = Extract<AuthContext, { kind: 'new_guardian' }>;
export type StudentAuth = Extract<AuthContext, { kind: 'student' }>;
export type AdminAuth = Extract<AuthContext, { kind: 'admin' }>;

/** Stable key for per-user rate limits and idempotency (ids only). */
export function authSubjectKey(auth: AuthContext): string {
  switch (auth.kind) {
    case 'guardian':
    case 'admin':
    case 'new_guardian':
      return `user:${auth.authUserId}`;
    case 'student':
      return `student:${auth.studentId}`;
  }
}
