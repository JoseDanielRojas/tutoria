// Integration test against a migrated database (Supabase local or CI Postgres 17).
// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from './client.ts';
import { withServiceRole } from './service.ts';
import { withUserContext } from './user-context.ts';

const url = process.env['TEST_DATABASE_URL'];

describe.skipIf(!url)('DB-01 / DB-04 withUserContext against Postgres', () => {
  let db: Db;
  const famA = randomUUID();
  const famB = randomUUID();
  const userA = randomUUID();
  const sofia = randomUUID();
  const mateo = randomUUID();
  const lucia = randomUUID();

  beforeAll(async () => {
    db = createDb({ connectionString: url ?? '' });
    // Fixtures as the connecting (owner) role.
    await sql`insert into auth.users (id, email) values (${userA}, ${`${userA}@example.com`})`.execute(
      db,
    );
    await db
      .insertInto('families')
      .values([
        { id: famA, name: 'A' },
        { id: famB, name: 'B' },
      ])
      .execute();
    await db
      .insertInto('students')
      .values([
        {
          id: sofia,
          family_id: famA,
          display_name: 'S',
          birth_date: '2016-03-01',
          grade: 4,
          level: 'primary',
        },
        {
          id: mateo,
          family_id: famA,
          display_name: 'M',
          birth_date: '2013-05-01',
          grade: 7,
          level: 'secondary',
        },
        {
          id: lucia,
          family_id: famB,
          display_name: 'L',
          birth_date: '2015-01-01',
          grade: 5,
          level: 'primary',
        },
      ])
      .execute();
  });

  afterAll(async () => {
    await db.deleteFrom('families').where('id', 'in', [famA, famB]).execute();
    await sql`delete from auth.users where id = ${userA}`.execute(db);
    await db.destroy();
  });

  it('DB-01 guardian sees only own family students', async () => {
    const ids = await withUserContext(
      db,
      { sub: userA, app_role: 'guardian', family_id: famA },
      (tx) => tx.selectFrom('students').select('id').execute(),
    );
    expect(ids.map((r) => r.id).sort()).toEqual([sofia, mateo].sort());
  });

  it('DB-01 student sees only herself', async () => {
    const ids = await withUserContext(
      db,
      { sub: sofia, app_role: 'student', family_id: famA, student_id: sofia },
      (tx) => tx.selectFrom('students').select('id').execute(),
    );
    expect(ids.map((r) => r.id)).toEqual([sofia]);
  });

  it('DB-01 claims and role do not leak outside the transaction', async () => {
    await withUserContext(db, { sub: userA, app_role: 'guardian', family_id: famA }, () =>
      Promise.resolve(),
    );
    const row = await sql<{ role: string; claims: string | null }>`
      select current_user as role, nullif(current_setting('request.jwt.claims', true), '') as claims`.execute(
      db,
    );
    expect(row.rows[0]?.role).not.toBe('authenticated');
    expect(row.rows[0]?.claims ?? null).toBeNull();
  });

  it('DB-04 service role bypasses RLS (caller must filter by family_id)', async () => {
    const count = await withServiceRole(
      db,
      { actor: 'worker', familyId: famB, reason: 'test' },
      async (tx, scope) => {
        const rows = await tx
          .selectFrom('students')
          .select('id')
          .where('family_id', '=', scope.familyId ?? '')
          .execute();
        return rows.length;
      },
    );
    expect(count).toBe(1);
  });
});
