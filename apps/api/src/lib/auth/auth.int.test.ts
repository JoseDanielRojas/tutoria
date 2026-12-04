// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { randomUUID } from 'node:crypto';
import { withUserContext } from '@tutoria/db';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';
import { authenticate, getAuth } from './middleware.ts';
import { signStudentToken } from './student-token.ts';

describe.skipIf(!TEST_DATABASE_URL)('BE-X-02 / BE-X-03 auth middleware against Postgres', () => {
  let h: Harness;
  let guardian: { id: string; token: string };
  const family = randomUUID();
  const student = randomUUID();
  const device = randomUUID();

  beforeAll(async () => {
    h = await createHarness();
    guardian = await h.newUser();
    await h.db.insertInto('families').values({ id: family, name: 'F' }).execute();
    const profile = await h.db
      .insertInto('profiles')
      .values({
        auth_user_id: guardian.id,
        family_id: family,
        role: 'guardian',
        display_name: 'G',
        email: 'g@example.com',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await h.db
      .insertInto('students')
      .values({
        id: student,
        family_id: family,
        display_name: 'S',
        birth_date: '2016-01-01',
        grade: 4,
        level: 'primary',
      })
      .execute();
    await h.db
      .insertInto('devices')
      .values({
        id: device,
        family_id: family,
        paired_by: profile.id,
        name: 'Tablet',
        platform: 'ios',
        refresh_token_hash: 'x',
      })
      .execute();

    // Test-only route: run a query under the resolved claims.
    h.app.get('/test/whoami', authenticate(h.api.auth), async (c) => {
      const auth = getAuth(c);
      if (auth.kind !== 'guardian' && auth.kind !== 'student') return c.json({ kind: auth.kind });
      const row = await withUserContext(h.db, auth.claims, async (tx) => {
        const r = await sql<{
          role: string;
          family: string | null;
          student: string | null;
        }>`select current_user as role, app.current_family_id() as family, app.current_student_id() as student`.execute(
          tx,
        );
        const students = await tx.selectFrom('students').select('id').execute();
        return { ...r.rows[0], students: students.length };
      });
      return c.json({ kind: auth.kind, ...row });
    });
  });

  afterAll(async () => {
    await h.close();
  });

  it('BE-X-03 guardian JWT runs queries as authenticated with the family claims', async () => {
    const res = await h.request('GET', '/test/whoami', { token: guardian.token });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      kind: 'guardian',
      role: 'authenticated',
      family,
      student: null,
      students: 1,
    });
  });

  it('BE-AUTH-07 a Supabase user without profile resolves as new_guardian', async () => {
    const other = await h.newUser();
    const res = await h.request('GET', '/test/whoami', { token: other.token });
    expect(res.body).toEqual({ kind: 'new_guardian' });
  });

  it('BE-X-02 student token runs queries with student claims', async () => {
    const { token } = await signStudentToken(
      h.api.auth.studentKeys,
      { studentId: student, familyId: family, deviceId: device },
      new Date(h.clock.now),
    );
    const res = await h.request('GET', '/test/whoami', { token });
    expect(res.body).toEqual({
      kind: 'student',
      role: 'authenticated',
      family,
      student,
      students: 1,
    });

    await h.db
      .updateTable('devices')
      .set({ revoked_at: new Date() })
      .where('id', '=', device)
      .execute();
    const revoked = await h.request('GET', '/test/whoami', { token });
    expect(revoked.status).toBe(401);
    expect(revoked.body).toMatchObject({ error: { code: 'DEVICE_REVOKED' } });
  });

  it('BE-X-02 a student token for another family is UNAUTHORIZED', async () => {
    const { token } = await signStudentToken(
      h.api.auth.studentKeys,
      { studentId: student, familyId: randomUUID(), deviceId: device },
      new Date(h.clock.now),
    );
    const res = await h.request('GET', '/test/whoami', { token });
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
  });

  it('BE-X-02 no token is UNAUTHORIZED', async () => {
    const res = await h.request('GET', '/test/whoami');
    expect(res.status).toBe(401);
  });
});
