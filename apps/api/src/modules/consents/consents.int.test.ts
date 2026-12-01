// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { ConsentList, GuardianMe, LegalVersions, MeResponse } from '@tutoria/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppError } from '../../lib/errors.ts';
import {
  createStudent,
  onboardFamily,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';
import { requireStudentConsents } from './service.ts';

describe.skipIf(!TEST_DATABASE_URL)('BE-AUTH-08 / BE-X-05 consents and legal versions', () => {
  let h: Harness;
  let famA: OnboardedFamily;
  let famB: OnboardedFamily;
  let studentA: string;

  beforeAll(async () => {
    h = await createHarness();
    famA = await onboardFamily(h, 'A');
    famB = await onboardFamily(h, 'B');
    studentA = (await createStudent(h, famA.token)).id;
  });
  afterAll(async () => {
    await h.close();
  });

  it('BE-AUTH-08 GET /v1/legal/versions lists every document with its current version', async () => {
    const res = await h.request('GET', '/v1/legal/versions');
    expect(res.status).toBe(200);
    const { documents } = LegalVersions.parse(res.body);
    expect(documents.map((d) => d.type).sort()).toEqual([
      'ai_processing',
      'calendar_access',
      'email_access',
      'minor_profile',
      'privacy_policy',
      'terms',
    ]);
    expect(documents.every((d) => d.version === '1.0')).toBe(true);
  });

  it('BE-AUTH-08 GET /v1/consents returns the current state per student and type', async () => {
    const res = await h.request('GET', '/v1/consents', { token: famA.token });
    expect(res.status).toBe(200);
    const { consents } = ConsentList.parse(res.body);
    expect(
      consents.map((c) => [c.type, c.studentId, c.granted, c.version, c.currentVersion]).sort(),
    ).toEqual(
      [
        ['ai_processing', studentA, true, '1.0', '1.0'],
        ['minor_profile', studentA, true, '1.0', '1.0'],
        ['privacy_policy', null, true, '1.0', '1.0'],
        ['terms', null, true, '1.0', '1.0'],
      ].sort(),
    );
    // Family isolation.
    const other = ConsentList.parse(
      (await h.request('GET', '/v1/consents', { token: famB.token })).body,
    );
    expect(other.consents.some((c) => c.studentId === studentA)).toBe(false);
  });

  it('BE-AUTH-08 DB-10 revoking appends a row; the student is then blocked (BE-X-05)', async () => {
    const res = await h.request('POST', '/v1/consents', {
      token: famA.token,
      body: { type: 'ai_processing', studentId: studentA, version: '1.0', granted: false },
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ type: 'ai_processing', studentId: studentA, granted: false });
    const rows = await h.db
      .selectFrom('consents')
      .select('granted')
      .where('student_id', '=', studentA)
      .where('consent_type', '=', 'ai_processing')
      .orderBy('created_at')
      .execute();
    expect(rows.map((r) => r.granted)).toEqual([true, false]);

    const guardianMe = GuardianMe.parse(
      (await h.request('GET', '/v1/me', { token: famA.token })).body,
    );
    expect(guardianMe.pendingConsents).toEqual([
      { type: 'ai_processing', studentId: studentA, currentVersion: '1.0', reason: 'revoked' },
    ]);
    const { token } = await studentTokenFor(h, famA, studentA);
    const studentMe = MeResponse.parse((await h.request('GET', '/v1/me', { token })).body);
    expect(studentMe.pendingConsents).toEqual([
      { type: 'ai_processing', studentId: studentA, currentVersion: '1.0', reason: 'revoked' },
    ]);

    const err = await requireStudentConsents(h.api, famA.familyId, studentA).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({
      code: 'CONSENT_REQUIRED',
      details: { consent: 'ai_processing', studentId: studentA },
    });
    await expect(
      requireStudentConsents(h.api, famA.familyId, studentA, ['minor_profile']),
    ).resolves.toBeUndefined();

    // Re-grant unblocks.
    await h.request('POST', '/v1/consents', {
      token: famA.token,
      body: { type: 'ai_processing', studentId: studentA, version: '1.0', granted: true },
    });
    await expect(requireStudentConsents(h.api, famA.familyId, studentA)).resolves.toBeUndefined();
  });

  it.each([
    [
      'student consent without studentId',
      { type: 'minor_profile', version: '1.0', granted: true },
      400,
    ],
    [
      'account consent with studentId',
      { type: 'terms', version: '1.0', granted: true, studentId: 'S' },
      400,
    ],
    ['outdated version', { type: 'calendar_access', version: '0.9', granted: true }, 400],
    ['unknown type', { type: 'photos', version: '1.0', granted: true }, 400],
  ])('BE-AUTH-08 rejects %s', async (_name, body, status) => {
    const withStudent = 'studentId' in body ? { ...body, studentId: studentA } : body;
    const res = await h.request('POST', '/v1/consents', { token: famA.token, body: withStudent });
    expect(res.status).toBe(status);
    expect(res.body).toMatchObject({ error: { code: 'VALIDATION' } });
  });

  it('DB-01 a guardian cannot record a consent for another family’s student', async () => {
    const res = await h.request('POST', '/v1/consents', {
      token: famB.token,
      body: { type: 'ai_processing', studentId: studentA, version: '1.0', granted: false },
    });
    expect(res.status).toBe(404);
  });

  it('BE-AUTH-08 students cannot read or write consents', async () => {
    const { token } = await studentTokenFor(h, famA, studentA);
    expect((await h.request('GET', '/v1/consents', { token })).status).toBe(403);
    const res = await h.request('POST', '/v1/consents', {
      token,
      body: { type: 'ai_processing', studentId: studentA, version: '1.0', granted: true },
    });
    expect(res.status).toBe(403);
  });
});
