import { sql } from 'kysely';
import { describe, expect, it } from 'vitest';
import { createRecordingDb } from './testing/recording-db.ts';
import { withUserContext } from './user-context.ts';

const FAMILY = '0000000a-0000-0000-0000-000000000000';
const STUDENT = '5a100000-0000-0000-0000-000000000000';
const USER = '00000000-0000-0000-0000-0000000000a1';

describe('BE-X-03 / DB-01 withUserContext', () => {
  it('DB-01 sets request.jwt.claims and role authenticated locally before running fn, in one transaction', async () => {
    const { db, queries } = createRecordingDb();
    const claims = { sub: USER, app_role: 'guardian', family_id: FAMILY } as const;

    const result = await withUserContext(db, claims, async (tx) => {
      await sql`select 1`.execute(tx);
      return 'ok';
    });

    expect(result).toBe('ok');
    expect(queries.map((q) => q.sql)).toEqual([
      'begin',
      "select set_config('request.jwt.claims', $1, true)",
      'set local role authenticated',
      'select 1',
      'commit',
    ]);
    expect(JSON.parse(String(queries[1]?.parameters[0]))).toEqual(claims);
  });

  it('DB-01 passes student claims with the keys app.current_*() read', async () => {
    const { db, queries } = createRecordingDb();
    await withUserContext(
      db,
      { sub: STUDENT, app_role: 'student', family_id: FAMILY, student_id: STUDENT },
      () => Promise.resolve(),
    );
    expect(JSON.parse(String(queries[1]?.parameters[0]))).toEqual({
      sub: STUDENT,
      app_role: 'student',
      family_id: FAMILY,
      student_id: STUDENT,
    });
  });

  it('DB-04 rolls back when fn throws', async () => {
    const { db, queries } = createRecordingDb();
    await expect(
      withUserContext(db, { sub: USER, app_role: 'guardian', family_id: FAMILY }, () =>
        Promise.reject(new Error('boom')),
      ),
    ).rejects.toThrow('boom');
    expect(queries.at(-1)?.sql).toBe('rollback');
  });

  it.each([
    ['guardian without family', { sub: USER, app_role: 'guardian', family_id: null }],
    ['student without student_id', { sub: STUDENT, app_role: 'student', family_id: FAMILY }],
    [
      'guardian with student_id',
      { sub: USER, app_role: 'guardian', family_id: FAMILY, student_id: STUDENT },
    ],
    ['unknown role', { sub: USER, app_role: 'service_role', family_id: FAMILY }],
    ['extra keys', { sub: USER, app_role: 'guardian', family_id: FAMILY, role: 'service_role' }],
  ])('DB-01 rejects invalid claims (%s) without opening a transaction', async (_name, claims) => {
    const { db, queries } = createRecordingDb();
    // @ts-expect-error invalid on purpose
    await expect(withUserContext(db, claims, () => Promise.resolve())).rejects.toThrow();
    expect(queries).toEqual([]);
  });
});
