// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { GuardianMe, Student } from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStudent, onboardFamily } from '../../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../../testing/harness.ts';

describe.skipIf(!TEST_DATABASE_URL)('DB-16 PIN hashes are server-only', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.close();
  });

  it('DB-16 BE-AUTH-03 BE-AUTH-09 PINs are set through the API, exposed only as hasPin', async () => {
    const fam = await onboardFamily(h);
    const student = await createStudent(h, fam.token);
    expect(student.hasPin).toBe(false);

    expect(
      (await h.request('PUT', '/v1/me/pin', { token: fam.token, body: { pin: '4821' } })).status,
    ).toBe(204);
    expect(
      (
        await h.request('PUT', `/v1/students/${student.id}/pin`, {
          token: fam.token,
          body: { pin: '1234' },
        })
      ).status,
    ).toBe(204);

    const me = GuardianMe.parse((await h.request('GET', '/v1/me', { token: fam.token })).body);
    expect(me.profile?.hasPin).toBe(true);
    const got = Student.parse(
      (await h.request('GET', `/v1/students/${student.id}`, { token: fam.token })).body,
    );
    expect(got.hasPin).toBe(true);

    // The hashes exist (argon2id) but the guardian's own DB role cannot read them.
    const stored = await h.db
      .selectFrom('students')
      .select('pin_hash')
      .where('id', '=', student.id)
      .executeTakeFirstOrThrow();
    expect(stored.pin_hash).toMatch(/^\$argon2id\$/);
    const claims = { sub: fam.userId, app_role: 'guardian' as const, family_id: fam.familyId };
    await expect(
      withUserContext(h.db, claims, (tx) => sql`select pin_hash from profiles`.execute(tx)),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      withUserContext(h.db, claims, (tx) => sql`select pin_hash from students`.execute(tx)),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('DB-16 BE-AUTH-03 another family cannot set a student PIN', async () => {
    const famA = await onboardFamily(h, 'A');
    const famB = await onboardFamily(h, 'B');
    const student = await createStudent(h, famA.token);
    const res = await h.request('PUT', `/v1/students/${student.id}/pin`, {
      token: famB.token,
      body: { pin: '1234' },
    });
    expect(res.status).toBe(404);
  });
});
