import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { createTestSupabase } from '../../testing/auth.ts';
import { AppError } from '../errors.ts';
import { resolveAuth, type AuthDeps, type IdentityResolver } from './middleware.ts';
import {
  generateStudentKeys,
  signStudentToken,
  STUDENT_TOKEN_TTL_SECONDS,
} from './student-token.ts';

const USER = '00000000-0000-0000-0000-0000000000a1';
const PROFILE = '000000a1-0000-0000-0000-000000000000';
const FAMILY = '0000000a-0000-0000-0000-000000000000';
const STUDENT = '5a100000-0000-0000-0000-000000000000';
const DEVICE = 'de0a0000-0000-0000-0000-000000000000';
const NOW = new Date('2026-12-01T12:00:00Z');

async function setup(identity: Partial<IdentityResolver> = {}) {
  const supabase = await createTestSupabase(() => NOW);
  const studentKeys = generateStudentKeys();
  const deps: AuthDeps = {
    supabase: supabase.config,
    studentKeys,
    now: () => NOW,
    identity: {
      findProfile: () =>
        Promise.resolve({ profileId: PROFILE, familyId: FAMILY, role: 'guardian' }),
      studentDeviceStatus: () => Promise.resolve('active'),
      ...identity,
    },
  };
  return { deps, supabase, studentKeys };
}

async function expectCode(p: Promise<unknown>, code: string): Promise<void> {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(AppError);
  expect((err as AppError).code).toBe(code);
}

describe('BE-X-02 / BE-X-03 auth resolution', () => {
  it('BE-X-02 rejects a missing or malformed Authorization header', async () => {
    const { deps } = await setup();
    await expectCode(resolveAuth(deps, undefined), 'UNAUTHORIZED');
    await expectCode(resolveAuth(deps, 'Basic abc'), 'UNAUTHORIZED');
    await expectCode(resolveAuth(deps, 'Bearer not-a-jwt'), 'UNAUTHORIZED');
  });

  it('BE-X-03 maps a Supabase guardian JWT to guardian claims', async () => {
    const { deps, supabase } = await setup();
    const token = await supabase.sign({ sub: USER, email: 'a@example.com' });
    const auth = await resolveAuth(deps, `Bearer ${token}`);
    expect(auth).toMatchObject({
      kind: 'guardian',
      profileId: PROFILE,
      familyId: FAMILY,
      claims: { sub: USER, app_role: 'guardian', family_id: FAMILY },
    });
  });

  it('BE-AUTH-07 a verified Supabase user without profile resolves to new_guardian', async () => {
    const { deps, supabase } = await setup({ findProfile: () => Promise.resolve(null) });
    const token = await supabase.sign({ sub: USER, email: 'a@example.com', name: 'Ana' });
    const auth = await resolveAuth(deps, `Bearer ${token}`);
    expect(auth).toMatchObject({ kind: 'new_guardian', authUserId: USER, metadataName: 'Ana' });
  });

  it('BE-AUTH-09 signedInAt prefers amr timestamps over iat', async () => {
    const { deps, supabase } = await setup();
    const iat = Math.floor(NOW.getTime() / 1000) - 60;
    const signIn = iat - 3600;
    const token = await supabase.sign({
      sub: USER,
      iat,
      amr: [{ method: 'password', timestamp: signIn }],
    });
    const auth = await resolveAuth(deps, `Bearer ${token}`);
    expect(auth.kind === 'guardian' && auth.signedInAt).toBe(signIn);
  });

  it('BE-X-02 rejects Supabase tokens with a wrong audience, expired, or signed by another key', async () => {
    const { deps, supabase } = await setup();
    await expectCode(
      resolveAuth(deps, `Bearer ${await supabase.sign({ sub: USER, audience: 'anon' })}`),
      'UNAUTHORIZED',
    );
    const old = Math.floor(NOW.getTime() / 1000) - 7200;
    await expectCode(
      resolveAuth(deps, `Bearer ${await supabase.sign({ sub: USER, iat: old })}`),
      'UNAUTHORIZED',
    );
    const other = await createTestSupabase(() => NOW);
    await expectCode(
      resolveAuth(deps, `Bearer ${await other.sign({ sub: USER })}`),
      'UNAUTHORIZED',
    );
    const hs = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(USER)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('super-secret-jwt-token-with-at-least-32-characters-long'));
    await expectCode(resolveAuth(deps, `Bearer ${hs}`), 'UNAUTHORIZED');
  });

  it('BE-X-02 maps a student EdDSA token to student claims', async () => {
    const { deps, studentKeys } = await setup();
    const { token, expiresAt } = await signStudentToken(
      studentKeys,
      { studentId: STUDENT, familyId: FAMILY, deviceId: DEVICE },
      NOW,
    );
    expect(expiresAt.getTime() - NOW.getTime()).toBe(STUDENT_TOKEN_TTL_SECONDS * 1000);
    const auth = await resolveAuth(deps, `Bearer ${token}`);
    expect(auth).toEqual({
      kind: 'student',
      studentId: STUDENT,
      familyId: FAMILY,
      deviceId: DEVICE,
      claims: { sub: STUDENT, app_role: 'student', family_id: FAMILY, student_id: STUDENT },
    });
  });

  it('BE-X-02 student tokens expire after 15 minutes and must be signed by the API key', async () => {
    const { deps, studentKeys } = await setup();
    const subject = { studentId: STUDENT, familyId: FAMILY, deviceId: DEVICE };
    const old = new Date(NOW.getTime() - (STUDENT_TOKEN_TTL_SECONDS + 1) * 1000);
    const expired = await signStudentToken(studentKeys, subject, old);
    await expectCode(resolveAuth(deps, `Bearer ${expired.token}`), 'UNAUTHORIZED');
    const forged = await signStudentToken(generateStudentKeys(), subject, NOW);
    await expectCode(resolveAuth(deps, `Bearer ${forged.token}`), 'UNAUTHORIZED');
  });

  it('BE-AUTH-06 a student token on a revoked device is DEVICE_REVOKED', async () => {
    const { deps, studentKeys } = await setup({
      studentDeviceStatus: () => Promise.resolve('revoked'),
    });
    const { token } = await signStudentToken(
      studentKeys,
      { studentId: STUDENT, familyId: FAMILY, deviceId: DEVICE },
      NOW,
    );
    await expectCode(resolveAuth(deps, `Bearer ${token}`), 'DEVICE_REVOKED');
  });
});
