import { sql, type Kysely, type Transaction } from 'kysely';
import { z } from 'zod';

/**
 * Service-role access (bypasses RLS). Exposed only through the `@tutoria/db/service`
 * subpath so it is never imported by accident; apps/api restricts that import to
 * workers, admin modules and the privileged auth repos via ESLint (DB-04, CLAUDE.md
 * privacy rules). `actor: 'auth'` covers identity lookups that must run before user
 * claims exist (BE-X-03) and service-only auth tables such as `pin_attempts` (DB-13).
 * `tutor` and `grader` cover server-only columns and tables written inline in a request
 * (`session_messages.llm_content`, `answers` grading fields, `question_keys`; DB-12, DB-15).
 * `ingest` covers content-ingestion work done inline in a request (M3/M4): the AI budget read
 * (`ai_usage` is service-only) and a student's material confirmation, which writes `topics` /
 * `learning_objectives` that students cannot write under RLS (BE-ING-05).
 * `privacy` covers the server-written privacy tables in a guardian request: `data_requests`
 * and `audit_log` rows (DB-33, DB-35), which guardians may read but never write.
 * `integrations` covers service-only secrets written inline in a request (`integration_secrets`,
 * DB-34); `notify` covers cross-recipient writes inside one family that the caller's RLS cannot
 * see (moving a push token between family members, notification rows created by a student's
 * activity for the guardians; BE-NOT-01).
 * `limits` covers the shared request-limit tables (`api_rate_limits`, `api_idempotency_keys`,
 * BE-X-07, BE-X-08, DB-23): rate-limit windows hold no family data and run with
 * `familyId: null`; idempotency rows carry the caller's family.
 *
 * Callers MUST still filter every query by `scope.familyId`. Admin reads of family
 * data MUST also write `audit_log` (DB-33).
 */
export const ServiceScope = z
  .object({
    actor: z.enum([
      'worker',
      'admin',
      'auth',
      'tutor',
      'grader',
      'ingest',
      'privacy',
      'integrations',
      'notify',
      'limits',
    ]),
    /** Family the work is scoped to. `null` only for cross-family maintenance jobs. */
    familyId: z.guid().nullable(),
    /** Short machine-readable reason, e.g. a queue name (`material.extract`). Never content. */
    reason: z.string().min(1).max(100),
  })
  .strict();
export type ServiceScope = z.infer<typeof ServiceScope>;

export async function withServiceRole<DBT, R>(
  db: Kysely<DBT>,
  scope: ServiceScope,
  fn: (tx: Transaction<DBT>, scope: ServiceScope) => Promise<R>,
): Promise<R> {
  const parsed = ServiceScope.parse(scope);
  return db.transaction().execute(async (tx) => {
    // No user claims in service context: app.current_*() return null.
    await sql`select set_config('request.jwt.claims', '', true)`.execute(tx);
    // Traceability only (visible in pg_stat_activity / logs); not a security boundary.
    await sql`select set_config('application_name', ${`tutoria:${parsed.actor}:${parsed.reason}`.slice(0, 63)}, true)`.execute(
      tx,
    );
    await sql`set local role service_role`.execute(tx);
    return fn(tx, parsed);
  });
}
