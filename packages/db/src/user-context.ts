import { sql, type Kysely, type Transaction } from 'kysely';
import { UserClaims } from './claims.ts';

/**
 * Runs `fn` in a transaction as the `authenticated` role with `request.jwt.claims`
 * set locally, so Postgres RLS applies to every query [BE-X-03, DB-01, DB-04].
 * Both settings are transaction-local (`set local`, `set_config(..., true)`) and are
 * discarded at commit/rollback, so pooled connections never leak identity.
 *
 * Every query on tenant data must go through this (CLAUDE.md privacy rules).
 */
export async function withUserContext<DBT, R>(
  db: Kysely<DBT>,
  claims: UserClaims,
  fn: (tx: Transaction<DBT>) => Promise<R>,
): Promise<R> {
  // Re-validate: claims are the only input that decides tenant isolation.
  const parsed = UserClaims.parse(claims);
  return db.transaction().execute(async (tx) => {
    await sql`select set_config('request.jwt.claims', ${JSON.stringify(parsed)}, true)`.execute(tx);
    await sql`set local role authenticated`.execute(tx);
    return fn(tx);
  });
}
