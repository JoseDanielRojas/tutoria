// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { GuardianMe } from '@tutoria/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACCOUNT_CONSENTS, onboardFamily } from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';

describe.skipIf(!TEST_DATABASE_URL)(
  'BE-AUTH-01 / BE-AUTH-07 / BE-AUTH-11 onboarding and me',
  () => {
    let h: Harness;
    beforeAll(async () => {
      h = await createHarness();
    });
    afterAll(async () => {
      await h.close();
    });

    const body = (overrides: Record<string, unknown> = {}) => ({
      familyName: 'Familia Rojas',
      timezone: 'America/Costa_Rica',
      consents: ACCOUNT_CONSENTS,
      ...overrides,
    });

    it('BE-AUTH-07 GET /v1/me for a signed-in user with no profile is 200 with empty state', async () => {
      const user = await h.newUser();
      const res = await h.request('GET', '/v1/me', { token: user.token });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        kind: 'guardian',
        profile: null,
        family: null,
        students: [],
        pendingConsents: [],
        setup: null,
      });
    });

    it('BE-X-02 GET /v1/me without a token is UNAUTHORIZED', async () => {
      const res = await h.request('GET', '/v1/me');
      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
    });

    it('BE-AUTH-01 creates family, owner profile and account consents in one call', async () => {
      const user = await h.newUser({ name: 'Ana' });
      const res = await h.request('POST', '/v1/onboarding', { token: user.token, body: body() });
      expect(res.status).toBe(201);
      const me = GuardianMe.parse(res.body);
      expect(me.profile).toMatchObject({
        displayName: 'Ana',
        email: `${user.id}@example.com`,
        isFamilyOwner: true,
        hasPin: false,
      });
      expect(me.family).toMatchObject({
        name: 'Familia Rojas',
        timezone: 'America/Costa_Rica',
        countryCode: 'CR',
        quietHoursStart: '20:00',
        quietHoursEnd: '06:30',
      });
      expect(me.students).toEqual([]);
      expect(me.pendingConsents).toEqual([]);
      expect(me.setup).toEqual({
        availability: false,
        calendar: false,
        studentModeDevice: false,
        notifications: false,
      });

      const consents = await h.db
        .selectFrom('consents')
        .select(['consent_type', 'granted', 'document_version', 'student_id'])
        .where('family_id', '=', me.family?.id ?? '')
        .orderBy('consent_type')
        .execute();
      expect(consents).toEqual([
        { consent_type: 'terms', granted: true, document_version: '1.0', student_id: null },
        {
          consent_type: 'privacy_policy',
          granted: true,
          document_version: '1.0',
          student_id: null,
        },
      ]);

      const again = await h.request('GET', '/v1/me', { token: user.token });
      expect(again.body).toEqual(me);
    });

    it('BE-X-08 a retried onboarding with the same Idempotency-Key replays the first response', async () => {
      const user = await h.newUser();
      const send = () =>
        h.request('POST', '/v1/onboarding', {
          token: user.token,
          body: body(),
          headers: { 'idempotency-key': 'onboard-retry-0001' },
        });
      const first = await send();
      expect(first.status).toBe(201);
      // The caller is now a guardian with a family; the stored entry was written without one.
      const retry = await send();
      expect(retry.status).toBe(201);
      expect(retry.headers.get('idempotent-replayed')).toBe('true');
      expect(retry.body).toEqual(first.body);
    });

    it('BE-AUTH-01 a second onboarding call is CONFLICT', async () => {
      const fam = await onboardFamily(h);
      const res = await h.request('POST', '/v1/onboarding', { token: fam.token, body: body() });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({
        error: { code: 'CONFLICT', details: { reason: 'profile_exists' } },
      });
    });

    it.each([
      [
        'missing privacy_policy',
        {
          consents: [
            ACCOUNT_CONSENTS[0],
            { type: 'calendar_access', version: '1.0', granted: true },
          ],
        },
      ],
      [
        'terms not granted',
        { consents: [{ ...ACCOUNT_CONSENTS[0], granted: false }, ACCOUNT_CONSENTS[1]] },
      ],
      [
        'outdated version',
        { consents: [{ ...ACCOUNT_CONSENTS[0], version: '0.9' }, ACCOUNT_CONSENTS[1]] },
      ],
      [
        'student consent type',
        {
          consents: [...ACCOUNT_CONSENTS, { type: 'minor_profile', version: '1.0', granted: true }],
        },
      ],
      ['duplicate consent', { consents: [...ACCOUNT_CONSENTS, ACCOUNT_CONSENTS[0]] }],
      ['unknown timezone', { timezone: 'Mars/Olympus' }],
      ['empty family name', { familyName: ' ' }],
    ])('BE-AUTH-01 rejects %s with VALIDATION and creates nothing', async (_name, overrides) => {
      const user = await h.newUser();
      const res = await h.request('POST', '/v1/onboarding', {
        token: user.token,
        body: body(overrides),
      });
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ error: { code: 'VALIDATION' } });
      const me = await h.request('GET', '/v1/me', { token: user.token });
      expect(me.body).toMatchObject({ profile: null });
    });

    it('BE-AUTH-11 setup flags follow availability, calendar, devices and push tokens', async () => {
      const fam = await onboardFamily(h);
      const { id: studentId } = await h.db
        .insertInto('students')
        .values({
          family_id: fam.familyId,
          display_name: 'S',
          birth_date: '2016-03-01',
          grade: 4,
          level: 'primary',
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await h.db
        .insertInto('study_availability')
        .values({
          family_id: fam.familyId,
          student_id: studentId,
          weekday: 1,
          start_time: '15:00',
          end_time: '16:00',
        })
        .execute();
      await h.db
        .insertInto('school_events')
        .values({
          family_id: fam.familyId,
          source: 'manual',
          type: 'exam',
          title: 'x',
          starts_at: new Date(),
        })
        .execute();
      await h.db
        .insertInto('push_tokens')
        .values({
          family_id: fam.familyId,
          profile_id: fam.profileId,
          expo_token: `ExponentPushToken[${fam.userId}]`,
          platform: 'ios',
        })
        .execute();
      await h.db
        .insertInto('devices')
        .values({
          family_id: fam.familyId,
          paired_by: fam.profileId,
          name: 'T',
          platform: 'ios',
          refresh_token_hash: 'x',
          revoked_at: new Date(),
        })
        .execute();

      const me = GuardianMe.parse((await h.request('GET', '/v1/me', { token: fam.token })).body);
      expect(me.setup).toEqual({
        availability: true,
        calendar: true,
        // Only a revoked device: student mode is not set up.
        studentModeDevice: false,
        notifications: true,
      });
      // No student consents were recorded for this student.
      expect(me.pendingConsents).toEqual([
        { type: 'minor_profile', studentId, currentVersion: '1.0', reason: 'missing' },
        { type: 'ai_processing', studentId, currentVersion: '1.0', reason: 'missing' },
      ]);
    });

    it('BE-X-06 logs carry no names or emails from onboarding', () => {
      const log = h.logs.join('');
      expect(log).not.toContain('Familia Rojas');
      expect(log).not.toContain('@example.com');
      expect(log).not.toContain('Ana');
    });
  },
);
