// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import {
  DeviceList,
  GuardianMe,
  MeResponse,
  PairDeviceResponse,
  StudentSessionResponse,
  type Student,
} from '@tutoria/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStudent, onboardFamily, type OnboardedFamily } from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';

const GUARDIAN_PIN = '918273';
const SOFIA_PIN = '482915';
const MATEO_PIN = '1357';

describe.skipIf(!TEST_DATABASE_URL)(
  'BE-AUTH-04 / BE-AUTH-05 / BE-AUTH-06 devices and student sessions',
  () => {
    let h: Harness;
    let fam: OnboardedFamily;
    let other: OnboardedFamily;
    let sofia: Student;
    let mateo: Student;
    const secrets: string[] = [];

    beforeAll(async () => {
      h = await createHarness();
      fam = await onboardFamily(h, 'A');
      other = await onboardFamily(h, 'B');
      sofia = await createStudent(h, fam.token, { displayName: 'Sofía', avatar: 'avatar-01' });
      mateo = await createStudent(h, fam.token, {
        displayName: 'Mateo',
        avatar: 'avatar-02',
        grade: 7,
        level: 'secondary',
      });
      await h.request('PUT', `/v1/students/${sofia.id}/pin`, {
        token: fam.token,
        body: { pin: SOFIA_PIN },
      });
      await h.request('PUT', `/v1/students/${mateo.id}/pin`, {
        token: fam.token,
        body: { pin: MATEO_PIN },
      });
    });
    afterAll(async () => {
      await h.close();
    });

    async function pair(f: OnboardedFamily, name = 'Tablet'): Promise<PairDeviceResponse> {
      const res = await h.request('POST', '/v1/devices', {
        token: f.token,
        body: { name, platform: 'ios' },
      });
      expect(res.status).toBe(201);
      const paired = PairDeviceResponse.parse(res.body);
      secrets.push(paired.deviceSecret);
      return paired;
    }
    const login = (
      d: PairDeviceResponse,
      studentId: string,
      pin: string,
      secret = d.deviceSecret,
    ) =>
      h.request('POST', '/v1/student-sessions', {
        body: { deviceId: d.deviceId, deviceSecret: secret, studentId, pin },
      });
    const refresh = (refreshToken: string) =>
      h.request('POST', '/v1/student-sessions/refresh', { body: { refreshToken } });

    it('BE-AUTH-04 pairing requires the guardian PIN', async () => {
      const res = await h.request('POST', '/v1/devices', {
        token: fam.token,
        body: { name: 'Tablet', platform: 'ios' },
      });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({
        error: { code: 'CONFLICT', details: { reason: 'guardian_pin_missing' } },
      });
      await h.request('PUT', '/v1/me/pin', { token: fam.token, body: { pin: GUARDIAN_PIN } });
      await h.request('PUT', '/v1/me/pin', { token: other.token, body: { pin: GUARDIAN_PIN } });
    });

    it('BE-AUTH-04 pairs a device, stores only the secret hash and lists devices', async () => {
      const d = await pair(fam, 'iPad de la casa');
      expect(d.deviceSecret).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(d.students.map((s) => [s.id, s.displayName, s.avatar])).toEqual([
        [sofia.id, 'Sofía', 'avatar-01'],
        [mateo.id, 'Mateo', 'avatar-02'],
      ]);
      const row = await h.db
        .selectFrom('devices')
        .select(['refresh_token_hash', 'paired_by'])
        .where('id', '=', d.deviceId)
        .executeTakeFirstOrThrow();
      expect(row.refresh_token_hash).not.toContain(d.deviceSecret);
      expect(row.refresh_token_hash).toMatch(/^[0-9a-f]{64}$/);
      expect(row.paired_by).toBe(fam.profileId);

      const { devices } = DeviceList.parse(
        (await h.request('GET', '/v1/devices', { token: fam.token })).body,
      );
      expect(devices.find((x) => x.id === d.deviceId)).toMatchObject({
        name: 'iPad de la casa',
        platform: 'ios',
        lastSeenAt: null,
        revokedAt: null,
      });
      const me = GuardianMe.parse((await h.request('GET', '/v1/me', { token: fam.token })).body);
      expect(me.setup?.studentModeDevice).toBe(true);

      // Family isolation.
      const otherList = DeviceList.parse(
        (await h.request('GET', '/v1/devices', { token: other.token })).body,
      );
      expect(otherList.devices.some((x) => x.id === d.deviceId)).toBe(false);
      expect(
        (await h.request('DELETE', `/v1/devices/${d.deviceId}`, { token: other.token })).status,
      ).toBe(404);
    });

    it('BE-AUTH-05 PIN login returns a 15 min student token and a refresh token', async () => {
      const d = await pair(fam);
      const res = await login(d, sofia.id, SOFIA_PIN);
      expect(res.status).toBe(201);
      const session = StudentSessionResponse.parse(res.body);
      secrets.push(session.refreshToken);
      expect(session.studentId).toBe(sofia.id);
      // JWT times are whole seconds.
      const ttl = Date.parse(session.accessTokenExpiresAt) - h.clock.now;
      expect(ttl).toBeGreaterThan(15 * 60 * 1000 - 1000);
      expect(ttl).toBeLessThanOrEqual(15 * 60 * 1000);

      // Sibling isolation: the token is Sofía's only.
      const me = MeResponse.parse(
        (await h.request('GET', '/v1/me', { token: session.accessToken })).body,
      );
      expect(me).toMatchObject({
        kind: 'student',
        student: { id: sofia.id, displayName: 'Sofía' },
      });
      expect((await h.request('GET', '/v1/students', { token: session.accessToken })).status).toBe(
        403,
      );
      expect((await h.request('GET', '/v1/devices', { token: session.accessToken })).status).toBe(
        403,
      );

      const { devices } = DeviceList.parse(
        (await h.request('GET', '/v1/devices', { token: fam.token })).body,
      );
      expect(devices.find((x) => x.id === d.deviceId)?.lastSeenAt).not.toBeNull();
    });

    it('BE-AUTH-05 5 wrong PINs lock that student on that device with retryAfterSeconds', async () => {
      const d = await pair(fam);
      const wrong6 = await login(d, sofia.id, '000000');
      const wrong4 = await login(d, sofia.id, '0000');
      // PIN_INCORRECT (422), not 401: the app keeps the device linked and retries calmly.
      expect(wrong6.status).toBe(422);
      expect(wrong6.body).toMatchObject({
        error: { code: 'PIN_INCORRECT', details: { attemptsRemaining: 4 } },
      });
      // Same answer whatever the length (apart from the count): the PIN length is not revealed.
      expect(wrong4.status).toBe(422);
      expect(wrong4.body).toMatchObject({
        error: { code: 'PIN_INCORRECT', details: { attemptsRemaining: 3 } },
      });
      for (let i = 0; i < 2; i++) expect((await login(d, sofia.id, '111111')).status).toBe(422);
      const fifth = await login(d, sofia.id, '222222');
      expect(fifth.status).toBe(429);
      expect(fifth.body).toMatchObject({
        error: { code: 'PIN_LOCKED', details: { retryAfterSeconds: 900 } },
      });

      h.clock.now += 5 * 60_000;
      const locked = await login(d, sofia.id, SOFIA_PIN);
      expect(locked.status).toBe(429);
      expect(locked.body).toMatchObject({
        error: { code: 'PIN_LOCKED', details: { retryAfterSeconds: 600 } },
      });

      // Per student + device: the sibling on the same device and Sofía on another device work.
      expect((await login(d, mateo.id, MATEO_PIN)).status).toBe(201);
      expect((await login(await pair(fam), sofia.id, SOFIA_PIN)).status).toBe(201);

      // Resetting the student PIN clears the lockout.
      await h.request('PUT', `/v1/students/${sofia.id}/pin`, {
        token: fam.token,
        body: { pin: SOFIA_PIN },
      });
      expect((await login(d, sofia.id, SOFIA_PIN)).status).toBe(201);
    });

    it('BE-AUTH-05 lockout expires after 15 minutes', async () => {
      const d = await pair(fam);
      for (let i = 0; i < 5; i++) await login(d, mateo.id, '9999');
      expect((await login(d, mateo.id, MATEO_PIN)).status).toBe(429);
      h.clock.now += 15 * 60_000 + 1000;
      expect((await login(d, mateo.id, MATEO_PIN)).status).toBe(201);
    });

    it('BE-AUTH-05 consecutive lockouts escalate to 1 h and 24 h; a correct PIN resets them', async () => {
      const d = await pair(fam);
      // Guardian tokens are signed against the clock: put it back for the next tests.
      const start = h.clock.now;
      try {
        const lockOnce = async (): Promise<unknown> => {
          for (let i = 0; i < 4; i++) expect((await login(d, mateo.id, '9999')).status).toBe(422);
          const fifth = await login(d, mateo.id, '9999');
          expect(fifth.status).toBe(429);
          return fifth.body;
        };
        const lockedFor = (seconds: number) => ({
          error: { code: 'PIN_LOCKED', details: { retryAfterSeconds: seconds } },
        });

        expect(await lockOnce()).toMatchObject(lockedFor(900));
        h.clock.now += 900_000;
        expect(await lockOnce()).toMatchObject(lockedFor(3600));
        h.clock.now += 3_600_000;
        expect(await lockOnce()).toMatchObject(lockedFor(86_400));
        h.clock.now += 86_400_000;
        // Capped at 24 h.
        expect(await lockOnce()).toMatchObject(lockedFor(86_400));
        h.clock.now += 86_400_000;

        // A correct PIN resets the escalation.
        expect((await login(d, mateo.id, MATEO_PIN)).status).toBe(201);
        expect(await lockOnce()).toMatchObject(lockedFor(900));
      } finally {
        h.clock.now = start;
      }
    });

    it('BE-AUTH-05 a day without lockouts or wrong PINs starts the escalation again', async () => {
      const d = await pair(fam);
      // Guardian tokens are signed against the clock: put it back for the next tests.
      const start = h.clock.now;
      try {
        for (let i = 0; i < 5; i++) await login(d, mateo.id, '9999');
        h.clock.now += 900_000;
        for (let i = 0; i < 4; i++) await login(d, mateo.id, '9999');
        const second = await login(d, mateo.id, '9999');
        expect(second.body).toMatchObject({ error: { details: { retryAfterSeconds: 3600 } } });
        // Quiet for a day after the 1 h lock ends: the next lockout is 15 min again.
        h.clock.now += 3_600_000 + 86_400_000;
        for (let i = 0; i < 4; i++) expect((await login(d, mateo.id, '9999')).status).toBe(422);
        const fresh = await login(d, mateo.id, '9999');
        expect(fresh.body).toMatchObject({ error: { details: { retryAfterSeconds: 900 } } });
      } finally {
        h.clock.now = start;
      }
    });

    it('BE-AUTH-05 device secret, family and consent checks', async () => {
      const d = await pair(fam);
      // A wrong secret or an unknown device means "not linked": DEVICE_REVOKED, like a revoked one.
      const badSecret = await login(d, sofia.id, SOFIA_PIN, 'x'.repeat(43));
      expect(badSecret.status).toBe(401);
      expect(badSecret.body).toMatchObject({ error: { code: 'DEVICE_REVOKED' } });
      const unknown = await login(
        { ...d, deviceId: '0d000000-0000-4000-8000-000000000000' },
        sofia.id,
        SOFIA_PIN,
      );
      expect(unknown.status).toBe(401);
      expect(unknown.body).toEqual(badSecret.body);

      // A student of another family cannot be reached from this device.
      const foreign = await createStudent(h, other.token, { displayName: 'Lucía' });
      expect((await login(d, foreign.id, '1234')).status).toBe(404);

      const noPin = await createStudent(h, fam.token, { displayName: 'Sin PIN' });
      const missing = await login(d, noPin.id, '1234');
      expect(missing.status).toBe(409);
      expect(missing.body).toMatchObject({ error: { details: { reason: 'student_pin_missing' } } });

      // BE-X-05: minor_profile revoked → CONSENT_REQUIRED.
      await h.request('PUT', `/v1/students/${noPin.id}/pin`, {
        token: fam.token,
        body: { pin: '2468' },
      });
      await h.request('POST', '/v1/consents', {
        token: fam.token,
        body: { type: 'minor_profile', studentId: noPin.id, version: '1.0', granted: false },
      });
      const blocked = await login(d, noPin.id, '2468');
      expect(blocked.status).toBe(403);
      expect(blocked.body).toMatchObject({
        error: {
          code: 'CONSENT_REQUIRED',
          details: { consent: 'minor_profile', studentId: noPin.id },
        },
      });

      expect(
        (await h.request('POST', '/v1/student-sessions', { body: { deviceId: d.deviceId } }))
          .status,
      ).toBe(400);
    });

    it('BE-AUTH-06 refresh rotates; a reused refresh token revokes the chain', async () => {
      const d = await pair(fam);
      const first = StudentSessionResponse.parse((await login(d, sofia.id, SOFIA_PIN)).body);
      const res = await refresh(first.refreshToken);
      expect(res.status).toBe(200);
      const second = StudentSessionResponse.parse(res.body);
      secrets.push(first.refreshToken, second.refreshToken);
      expect(second.refreshToken).not.toBe(first.refreshToken);
      expect(second.studentId).toBe(sofia.id);
      expect((await h.request('GET', '/v1/me', { token: second.accessToken })).status).toBe(200);

      const reuse = await refresh(first.refreshToken);
      expect(reuse.status).toBe(401);
      expect(reuse.body).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
      // The chain is revoked: the legitimate newer token no longer works either.
      expect((await refresh(second.refreshToken)).status).toBe(401);
      expect((await refresh('y'.repeat(43))).status).toBe(401);
    });

    it('BE-AUTH-06 refresh tokens expire after 30 days', async () => {
      const d = await pair(fam);
      const s = StudentSessionResponse.parse((await login(d, mateo.id, MATEO_PIN)).body);
      const start = h.clock.now;
      h.clock.now += 31 * 24 * 3600 * 1000;
      expect((await refresh(s.refreshToken)).status).toBe(401);
      h.clock.now = start; // keep the guardian session valid for the next tests
    });

    it('BE-AUTH-06 revoking a device → DEVICE_REVOKED for login, refresh and access tokens', async () => {
      const d = await pair(fam);
      const s = StudentSessionResponse.parse((await login(d, sofia.id, SOFIA_PIN)).body);
      await login(d, mateo.id, '0000');
      expect(
        await h.db
          .selectFrom('pin_attempts')
          .select('id')
          .where('device_id', '=', d.deviceId)
          .execute(),
      ).toHaveLength(2);

      expect(
        (await h.request('DELETE', `/v1/devices/${d.deviceId}`, { token: fam.token })).status,
      ).toBe(204);
      // Idempotent.
      expect(
        (await h.request('DELETE', `/v1/devices/${d.deviceId}`, { token: fam.token })).status,
      ).toBe(204);

      for (const res of [
        await login(d, sofia.id, SOFIA_PIN),
        await refresh(s.refreshToken),
        await h.request('GET', '/v1/me', { token: s.accessToken }),
      ]) {
        expect(res.status).toBe(401);
        expect(res.body).toMatchObject({ error: { code: 'DEVICE_REVOKED' } });
      }
      expect(
        await h.db
          .selectFrom('pin_attempts')
          .select('id')
          .where('device_id', '=', d.deviceId)
          .execute(),
      ).toEqual([]);
      const tokens = await h.db
        .selectFrom('student_refresh_tokens')
        .select('revoked_at')
        .where('device_id', '=', d.deviceId)
        .execute();
      expect(tokens.every((t) => t.revoked_at !== null)).toBe(true);
      const { devices } = DeviceList.parse(
        (await h.request('GET', '/v1/devices', { token: fam.token })).body,
      );
      expect(devices.find((x) => x.id === d.deviceId)?.revokedAt).not.toBeNull();
      expect(
        (await h.request('DELETE', '/v1/devices/not-a-uuid', { token: fam.token })).status,
      ).toBe(404);
    });

    it('BE-AUTH-12 PINs, device secrets and tokens never reach the logs', () => {
      const log = h.logs.join('');
      for (const secret of [GUARDIAN_PIN, SOFIA_PIN, ...secrets]) expect(log).not.toContain(secret);
      expect(log).toContain('"subjectKind":"student"');
    });
  },
);
