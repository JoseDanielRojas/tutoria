// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { GuardianMe } from '@tutoria/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InMemoryRateLimiter } from '../../lib/rate-limit.ts';
import {
  createStudent,
  onboardFamily,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';

const PIN = '730518';
const NEW_PIN = '264093';

describe.skipIf(!TEST_DATABASE_URL)('BE-AUTH-09 / BE-AUTH-10 guardian PIN', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness({ rateLimiter: new InMemoryRateLimiter() });
  });
  afterAll(async () => {
    await h.close();
  });

  async function pairDevice(fam: OnboardedFamily, revoked = false): Promise<string> {
    const row = await h.db
      .insertInto('devices')
      .values({
        family_id: fam.familyId,
        paired_by: fam.profileId,
        name: 'Tablet',
        platform: 'android',
        refresh_token_hash: 'x',
        revoked_at: revoked ? new Date() : null,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  }

  const setPin = (token: string, body: Record<string, unknown>) =>
    h.request('PUT', '/v1/me/pin', { token, body });
  const verify = (token: string, deviceId: string | undefined, pin: string) =>
    h.request('POST', '/v1/me/pin/verify', {
      token,
      body: { pin },
      headers: deviceId === undefined ? {} : { 'X-Device-Id': deviceId },
    });
  /** A guardian token whose last real sign-in was `minutes` ago (silently refreshed since). */
  const tokenSignedInAgo = (fam: OnboardedFamily, minutes: number) => {
    const now = Math.floor(h.clock.now / 1000);
    return h.tokenFor(fam.userId, {
      iat: now - 30,
      amr: [{ method: 'password', timestamp: now - minutes * 60 }],
    });
  };

  it('BE-AUTH-09 first set needs only the guardian session and stores argon2id', async () => {
    const fam = await onboardFamily(h);
    const res = await setPin(await tokenSignedInAgo(fam, 600), { pin: PIN });
    expect(res.status).toBe(204);
    const row = await h.db
      .selectFrom('profiles')
      .select('pin_hash')
      .where('id', '=', fam.profileId)
      .executeTakeFirstOrThrow();
    expect(row.pin_hash?.startsWith('$argon2id$')).toBe(true);
    const me = GuardianMe.parse((await h.request('GET', '/v1/me', { token: fam.token })).body);
    expect(me.profile?.hasPin).toBe(true);
  });

  it('BE-AUTH-09 changing needs currentPin or a sign-in ≤ 5 min ago', async () => {
    const fam = await onboardFamily(h);
    await setPin(fam.token, { pin: PIN });
    const stale = await tokenSignedInAgo(fam, 10);

    const noProof = await setPin(stale, { pin: NEW_PIN });
    expect(noProof.status).toBe(403);
    expect(noProof.body).toMatchObject({ error: { code: 'RECENT_AUTH_REQUIRED' } });

    const wrong = await setPin(stale, { pin: NEW_PIN, currentPin: '000000' });
    expect(wrong.status).toBe(422);
    expect(wrong.body).toMatchObject({
      error: { code: 'PIN_INCORRECT', details: { attemptsRemaining: 4 } },
    });

    expect((await setPin(stale, { pin: NEW_PIN, currentPin: PIN })).status).toBe(204);
    // "Olvidé mi PIN": fresh sign-in, no currentPin.
    expect((await setPin(await tokenSignedInAgo(fam, 2), { pin: PIN })).status).toBe(204);
  });

  it('BE-AUTH-09 guessing currentPin is limited to 5 tries per 15 min', async () => {
    const fam = await onboardFamily(h);
    await setPin(fam.token, { pin: PIN });
    const stale = await tokenSignedInAgo(fam, 10);
    for (let i = 0; i < 5; i++) {
      const res = await setPin(stale, { pin: NEW_PIN, currentPin: '111111' });
      expect(res.status).toBe(422);
      expect(res.body).toMatchObject({
        error: { code: 'PIN_INCORRECT', details: { attemptsRemaining: 4 - i } },
      });
    }
    const locked = await setPin(stale, { pin: NEW_PIN, currentPin: PIN });
    expect(locked.status).toBe(429);
    expect(locked.body).toMatchObject({ error: { code: 'PIN_LOCKED' } });
  });

  it('BE-AUTH-10 verifies on a paired device; 5 wrong → PIN_LOCKED with retryAfterSeconds', async () => {
    const fam = await onboardFamily(h);
    await setPin(fam.token, { pin: PIN });
    const device = await pairDevice(fam);

    const ok = await verify(fam.token, device, PIN);
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ ok: true });

    for (let i = 1; i <= 4; i++) {
      const res = await verify(fam.token, device, '999999');
      // 422, not 401: a typo must not look like a lost guardian session.
      expect(res.status).toBe(422);
      expect(res.body).toMatchObject({
        error: { code: 'PIN_INCORRECT', details: { attemptsRemaining: 5 - i } },
      });
    }
    const fifth = await verify(fam.token, device, '999999');
    expect(fifth.status).toBe(429);
    expect(fifth.body).toMatchObject({
      error: { code: 'PIN_LOCKED', details: { retryAfterSeconds: 900 } },
    });

    // Locked: even the right PIN is refused, with the remaining time.
    h.clock.now += 60_000;
    const stillLocked = await verify(fam.token, device, PIN);
    expect(stillLocked.status).toBe(429);
    expect(stillLocked.body).toMatchObject({
      error: { code: 'PIN_LOCKED', details: { retryAfterSeconds: 840 } },
    });

    // The lockout is per device: another paired device is not locked.
    const other = await pairDevice(fam);
    expect((await verify(fam.token, other, PIN)).status).toBe(200);

    // After 15 minutes the count starts again.
    h.clock.now += 15 * 60_000;
    expect((await verify(fam.token, device, PIN)).status).toBe(200);
    const row = await h.db
      .selectFrom('pin_attempts')
      .select(['failed_count', 'locked_until'])
      .where('device_id', '=', device)
      .executeTakeFirstOrThrow();
    expect(row).toEqual({ failed_count: 0, locked_until: null });
  });

  it('BE-AUTH-09 setting the PIN clears the guardian lockouts', async () => {
    const fam = await onboardFamily(h);
    await setPin(fam.token, { pin: PIN });
    const device = await pairDevice(fam);
    for (let i = 0; i < 5; i++) await verify(fam.token, device, '999999');
    expect((await verify(fam.token, device, PIN)).status).toBe(429);
    expect((await setPin(await tokenSignedInAgo(fam, 1), { pin: NEW_PIN })).status).toBe(204);
    expect((await verify(fam.token, device, NEW_PIN)).status).toBe(200);
  });

  it('BE-AUTH-10 header, device and PIN preconditions', async () => {
    const fam = await onboardFamily(h);
    const device = await pairDevice(fam);
    const missing = await verify(fam.token, device, PIN);
    expect(missing.status).toBe(409);
    expect(missing.body).toMatchObject({
      error: { code: 'CONFLICT', details: { reason: 'guardian_pin_missing' } },
    });
    await setPin(fam.token, { pin: PIN });

    expect((await verify(fam.token, undefined, PIN)).status).toBe(400);
    expect((await verify(fam.token, 'not-a-uuid', PIN)).status).toBe(400);

    const revoked = await verify(fam.token, await pairDevice(fam, true), PIN);
    expect(revoked.status).toBe(401);
    expect(revoked.body).toMatchObject({ error: { code: 'DEVICE_REVOKED' } });

    // Another family's device is invisible (RLS).
    const famB = await onboardFamily(h);
    const foreign = await pairDevice(famB);
    expect((await verify(fam.token, foreign, PIN)).status).toBe(404);
  });

  it('BE-AUTH-10 students cannot use the guardian PIN endpoints', async () => {
    const fam = await onboardFamily(h);
    const student = await createStudent(h, fam.token);
    const { token, deviceId } = await studentTokenFor(h, fam, student.id);
    expect((await setPin(token, { pin: PIN })).status).toBe(403);
    expect((await verify(token, deviceId, PIN)).status).toBe(403);
  });

  it('BE-AUTH-12 PINs never reach the logs; lockouts log ids and counts', () => {
    const log = h.logs.join('');
    for (const secret of [PIN, NEW_PIN, '999999', '111111', 'argon2']) {
      expect(log).not.toContain(secret);
    }
    expect(log).toContain('"msg":"pin lockout"');
    expect(log).toMatch(/"subjectKind":"guardian"/);
  });
});
