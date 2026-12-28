import { describe, expect, it } from 'vitest';
import { withServiceRole } from './service.ts';
import { createRecordingDb } from './testing/recording-db.ts';

const FAMILY = '0000000a-0000-0000-0000-000000000000';

describe('DB-04 withServiceRole', () => {
  it('DB-04 clears user claims and switches to service_role inside a transaction', async () => {
    const { db, queries } = createRecordingDb();
    const scope = { actor: 'worker', familyId: FAMILY, reason: 'material.extract' } as const;
    const seen = await withServiceRole(db, scope, (_tx, s) => Promise.resolve(s.familyId));

    expect(seen).toBe(FAMILY);
    expect(queries.map((q) => q.sql)).toEqual([
      'begin',
      "select set_config('request.jwt.claims', '', true)",
      "select set_config('application_name', $1, true)",
      'set local role service_role',
      'commit',
    ]);
    expect(queries[2]?.parameters[0]).toBe('tutoria:worker:material.extract');
  });

  it('DB-04 requires an explicit actor and reason', async () => {
    const { db, queries } = createRecordingDb();
    await expect(
      // @ts-expect-error missing reason on purpose
      withServiceRole(db, { actor: 'worker', familyId: FAMILY }, () => Promise.resolve()),
    ).rejects.toThrow();
    expect(queries).toEqual([]);
  });
});
