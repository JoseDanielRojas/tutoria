// `ai_usage` metering and family budget state [BE-AI-02, BE-AI-04]. `ai_usage` is service-only
// (RLS forced, no policies), so this runs with the service role, always filtered by family_id
// (DB-04). Used by the worker (actor `worker`) and by request-time budget gates (`ingest`).
import type { AiUsageRecord, AiUsageRepository, FamilyBudgetState } from '@tutoria/ai';
import type { Db } from '@tutoria/db';
import { withServiceRole, type ServiceScope } from '@tutoria/db/service';
import { sql } from 'kysely';

export function dbUsageRepository(db: Db, actor: ServiceScope['actor']): AiUsageRepository {
  return {
    async getBudgetState(familyId: string, at: Date): Promise<FamilyBudgetState> {
      return withServiceRole(db, { actor, familyId, reason: 'ai.budget_state' }, async (tx) => {
        const family = await tx
          .selectFrom('families')
          .select('ai_monthly_budget_usd')
          .where('id', '=', familyId)
          .executeTakeFirst();
        // Same month boundary as the `family_ai_spend_month` view (UTC).
        const spent = await tx
          .selectFrom('ai_usage')
          .select(sql<string>`coalesce(sum(cost_usd), 0)`.as('spent'))
          .where('family_id', '=', familyId)
          .where(
            'created_at',
            '>=',
            sql<Date>`date_trunc('month', ${at}::timestamptz at time zone 'UTC') at time zone 'UTC'`,
          )
          .executeTakeFirstOrThrow();
        return {
          spentUsd: Number(spent.spent),
          // A deleted family has no budget: block (budgetLevel treats 0 as exceeded).
          budgetUsd: family ? Number(family.ai_monthly_budget_usd) : 0,
        };
      });
    },
    async record(row: AiUsageRecord): Promise<void> {
      await withServiceRole(
        db,
        { actor, familyId: row.familyId, reason: `ai.usage.${row.feature}` },
        (tx) =>
          tx
            .insertInto('ai_usage')
            .values({
              family_id: row.familyId,
              student_id: row.studentId,
              feature: row.feature,
              model: row.model,
              input_tokens: row.inputTokens,
              output_tokens: row.outputTokens,
              cache_read_tokens: row.cacheReadTokens,
              cache_write_tokens: row.cacheWriteTokens,
              cost_usd: row.costUsd.toFixed(6),
              request_id: row.requestId,
              created_at: row.createdAt,
            })
            .execute(),
      );
    },
  };
}
