import { SCHOOL_SEARCH_LIMIT, type SchoolSummary } from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import { sql } from 'kysely';
import type { ApiDeps } from '../../deps.ts';
import type { GuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';

/** Escapes `%`, `_` and `\` so the search text is matched literally inside `like`. */
function likeLiteral(text: string): string {
  return text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * `GET /v1/schools?q=` [BE-AUTH-13]: global `schools` catalog (readable by every signed-in user
 * under RLS) filtered by the family's country, matched case- and accent-insensitively anywhere in
 * the name. Names starting with the text come first, then alphabetical. The query text is never
 * logged.
 */
export async function searchSchools(
  api: ApiDeps,
  auth: GuardianAuth,
  q: string,
): Promise<SchoolSummary[]> {
  const needle = likeLiteral(q.toLowerCase());
  return withUserContext(api.db, auth.claims, async (tx) => {
    const family = await tx
      .selectFrom('families')
      .select('country_code')
      .where('id', '=', auth.familyId)
      .executeTakeFirst();
    if (!family) throw new AppError('UNAUTHORIZED');
    const name = sql<string>`extensions.unaccent(lower(schools.name))`;
    const text = sql<string>`extensions.unaccent(${needle})`;
    return tx
      .selectFrom('schools')
      .select(['id', 'name'])
      .where('country_code', '=', family.country_code)
      .where(sql<boolean>`${name} like '%' || ${text} || '%'`)
      .orderBy(sql`${name} like ${text} || '%'`, 'desc')
      .orderBy('name')
      .orderBy('id')
      .limit(SCHOOL_SEARCH_LIMIT)
      .execute();
  });
}
