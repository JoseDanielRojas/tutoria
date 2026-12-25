import type { Context, MiddlewareHandler } from 'hono';
import { decodeJwt } from 'jose';
import { AppError } from '../errors.ts';
import type { AppEnv } from '../hono-env.ts';
import type { AuthContext, GuardianAuth, NewGuardianAuth, StudentAuth } from './context.ts';
import { authSubjectKey } from './context.ts';
import {
  STUDENT_TOKEN_ISSUER,
  verifyStudentToken,
  type StudentTokenKeys,
} from './student-token.ts';
import {
  lastSignInAt,
  metadataName,
  verifySupabaseToken,
  type SupabaseTokenConfig,
} from './supabase-token.ts';

/** Identity lookups the middleware needs (privileged; see modules/auth/privileged). */
export interface IdentityResolver {
  findProfile(
    authUserId: string,
  ): Promise<{ profileId: string; familyId: string | null; role: 'guardian' | 'admin' } | null>;
  studentDeviceStatus(input: {
    familyId: string;
    deviceId: string;
    studentId: string;
  }): Promise<'active' | 'revoked' | 'unknown'>;
}

export interface AuthDeps {
  supabase: SupabaseTokenConfig;
  studentKeys: StudentTokenKeys;
  identity: IdentityResolver;
  now: () => Date;
}

function bearerToken(header: string | undefined): string {
  const match = /^Bearer ([A-Za-z0-9._~+/=-]+)$/.exec(header ?? '');
  if (!match?.[1]) throw new AppError('UNAUTHORIZED');
  return match[1];
}

function tokenIssuer(token: string): string | undefined {
  try {
    return decodeJwt(token).iss;
  } catch {
    throw new AppError('UNAUTHORIZED');
  }
}

/** Verifies the token and maps it to an `AuthContext` [BE-X-02, BE-X-03]. */
export async function resolveAuth(
  deps: AuthDeps,
  header: string | undefined,
): Promise<AuthContext> {
  const token = bearerToken(header);
  const now = deps.now();

  if (tokenIssuer(token) === STUDENT_TOKEN_ISSUER) {
    const payload = await verifyStudentToken(deps.studentKeys, token, now).catch(() => {
      throw new AppError('UNAUTHORIZED');
    });
    const status = await deps.identity.studentDeviceStatus({
      familyId: payload.fam,
      deviceId: payload.did,
      studentId: payload.sub,
    });
    if (status === 'revoked') throw new AppError('DEVICE_REVOKED');
    if (status !== 'active') throw new AppError('UNAUTHORIZED');
    return {
      kind: 'student',
      studentId: payload.sub,
      familyId: payload.fam,
      deviceId: payload.did,
      claims: {
        sub: payload.sub,
        app_role: 'student',
        family_id: payload.fam,
        student_id: payload.sub,
      },
    };
  }

  const payload = await verifySupabaseToken(deps.supabase, token, now).catch(() => {
    throw new AppError('UNAUTHORIZED');
  });
  const profile = await deps.identity.findProfile(payload.sub);
  if (!profile) {
    return {
      kind: 'new_guardian',
      authUserId: payload.sub,
      email: payload.email ?? null,
      metadataName: metadataName(payload),
      signedInAt: lastSignInAt(payload),
    };
  }
  if (profile.role === 'admin') {
    return {
      kind: 'admin',
      authUserId: payload.sub,
      profileId: profile.profileId,
      claims: { sub: payload.sub, app_role: 'admin', family_id: profile.familyId },
    };
  }
  if (profile.familyId === null) throw new AppError('FORBIDDEN');
  return {
    kind: 'guardian',
    authUserId: payload.sub,
    profileId: profile.profileId,
    familyId: profile.familyId,
    signedInAt: lastSignInAt(payload),
    claims: { sub: payload.sub, app_role: 'guardian', family_id: profile.familyId },
  };
}

/** Requires a valid bearer token; sets `auth` and `clientKey`. */
export function authenticate(deps: AuthDeps): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const auth = await resolveAuth(deps, c.req.header('authorization'));
    c.set('auth', auth);
    c.set('clientKey', authSubjectKey(auth));
    await next();
  };
}

export function getAuth(c: Context<AppEnv>): AuthContext {
  const auth = c.get('auth');
  if (!auth) throw new AppError('UNAUTHORIZED');
  return auth;
}

/** Guardian with a profile and family. A signed-in user before onboarding gets `FORBIDDEN`. */
export function requireGuardian(c: Context<AppEnv>): GuardianAuth {
  const auth = getAuth(c);
  if (auth.kind !== 'guardian') throw new AppError('FORBIDDEN');
  return auth;
}

export function requireNewGuardian(c: Context<AppEnv>): NewGuardianAuth {
  const auth = getAuth(c);
  if (auth.kind === 'guardian') {
    throw new AppError('CONFLICT', undefined, 'Profile already exists', {
      reason: 'profile_exists',
    });
  }
  if (auth.kind !== 'new_guardian') throw new AppError('FORBIDDEN');
  return auth;
}

/** A guardian with a family, or a student (endpoints marked G,S in specs/backend.md §4). */
export function requireGuardianOrStudent(c: Context<AppEnv>): GuardianAuth | StudentAuth {
  const auth = getAuth(c);
  if (auth.kind !== 'guardian' && auth.kind !== 'student') throw new AppError('FORBIDDEN');
  return auth;
}

export function requireStudent(c: Context<AppEnv>): StudentAuth {
  const auth = getAuth(c);
  if (auth.kind !== 'student') throw new AppError('FORBIDDEN');
  return auth;
}

/** Guardian or student of a family (`G,S` endpoints); RLS then scopes the rows. */
export function requireFamilyMember(c: Context<AppEnv>): GuardianAuth | StudentAuth {
  const auth = getAuth(c);
  if (auth.kind !== 'guardian' && auth.kind !== 'student') throw new AppError('FORBIDDEN');
  return auth;
}
