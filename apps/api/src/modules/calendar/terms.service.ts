// School terms (`GET/POST /v1/school-terms`, specs/backend.md §4 Calendar).
import type { CreateSchoolTermRequest, SchoolTerm } from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import { sql } from 'kysely';
import type { ApiDeps } from '../../deps.ts';
import type { GuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { PG, pgErrorCode } from '../../lib/pg-errors.ts';
import type { Tx } from './repo.ts';

function selectTerms(tx: Tx, familyId: string) {
  return tx
    .selectFrom('school_terms')
    .select([
      'id',
      'name',
      'school_id',
      sql<string>`to_char(starts_on, 'YYYY-MM-DD')`.as('starts_on'),
      sql<string>`to_char(ends_on, 'YYYY-MM-DD')`.as('ends_on'),
    ])
    .where('family_id', '=', familyId)
    .orderBy('starts_on')
    .orderBy('id');
}

const toTerm = (r: {
  id: string;
  name: string;
  school_id: string | null;
  starts_on: string;
  ends_on: string;
}): SchoolTerm => ({
  id: r.id,
  name: r.name,
  schoolId: r.school_id,
  startsOn: r.starts_on,
  endsOn: r.ends_on,
});

export function listTerms(api: ApiDeps, auth: GuardianAuth): Promise<SchoolTerm[]> {
  return withUserContext(api.db, auth.claims, async (tx) =>
    (await selectTerms(tx, auth.familyId).execute()).map(toTerm),
  );
}

export function createTerm(
  api: ApiDeps,
  auth: GuardianAuth,
  body: CreateSchoolTermRequest,
): Promise<SchoolTerm> {
  return withUserContext(api.db, auth.claims, async (tx) => {
    const row = await tx
      .insertInto('school_terms')
      .values({
        family_id: auth.familyId,
        name: body.name,
        school_id: body.schoolId ?? null,
        starts_on: body.startsOn,
        ends_on: body.endsOn,
      })
      .returning('id')
      .executeTakeFirstOrThrow()
      .catch((err: unknown) => {
        if (pgErrorCode(err) === PG.foreignKeyViolation) {
          throw new AppError('VALIDATION', undefined, 'Unknown reference', [
            { path: ['schoolId'], code: 'unknown_reference' },
          ]);
        }
        throw err;
      });
    const term = await selectTerms(tx, auth.familyId).where('id', '=', row.id).executeTakeFirst();
    if (!term) throw new AppError('INTERNAL');
    return toTerm(term);
  });
}
