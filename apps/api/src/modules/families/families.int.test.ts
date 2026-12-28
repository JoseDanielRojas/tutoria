// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { Family, MeResponse } from '@tutoria/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createStudent,
  onboardFamily,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';

describe.skipIf(!TEST_DATABASE_URL)('BE-X-09 PATCH /v1/families/me', () => {
  let h: Harness;
  let famA: OnboardedFamily;
  let famB: OnboardedFamily;

  beforeAll(async () => {
    h = await createHarness();
    famA = await onboardFamily(h, 'A');
    famB = await onboardFamily(h, 'B');
  });
  afterAll(async () => {
    await h.close();
  });

  it('BE-X-09 updates timezone and quiet hours of the caller family only', async () => {
    const res = await h.request('PATCH', '/v1/families/me', {
      token: famA.token,
      body: { timezone: 'America/Mexico_City', quietHoursStart: '21:30', quietHoursEnd: '07:00' },
    });
    expect(res.status).toBe(200);
    expect(Family.parse(res.body)).toMatchObject({
      id: famA.familyId,
      timezone: 'America/Mexico_City',
      quietHoursStart: '21:30',
      quietHoursEnd: '07:00',
    });
    const meB = MeResponse.parse((await h.request('GET', '/v1/me', { token: famB.token })).body);
    expect(meB.kind === 'guardian' && meB.family?.timezone).toBe('America/Costa_Rica');
  });

  it('BE-X-09 rejects an unknown timezone, bad times and empty bodies', async () => {
    for (const body of [{ timezone: 'Mars/Base' }, { quietHoursEnd: '7:00' }, {}]) {
      const res = await h.request('PATCH', '/v1/families/me', { token: famA.token, body });
      expect(res.status).toBe(400);
    }
  });

  it('BE-X-09 students cannot change family settings', async () => {
    const student = await createStudent(h, famA.token);
    const { token } = await studentTokenFor(h, famA, student.id);
    const res = await h.request('PATCH', '/v1/families/me', {
      token,
      body: { quietHoursStart: '22:00' },
    });
    expect(res.status).toBe(403);
  });
});
