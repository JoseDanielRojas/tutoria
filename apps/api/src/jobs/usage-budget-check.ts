// Job `usage.budget_check` (hourly) [BE-AI-04]: families at ≥ 80% of
// `ai_monthly_budget_usd` in the current UTC month (same month as `family_ai_spend_month` and
// packages/ai budget checks) get one `budget_warning` push per guardian per month (dedupe key).
// Admins are told through the structured `usage.budget_warning` log event (alerting) and the
// `GET /v1/admin/budgets` dashboard; notification rows always belong to one family, so admin
// rows there would show up in the family's notification list. Blocking at 100% stays in
// packages/ai (AI_BUDGET_EXCEEDED). Idempotent.
import { budgetLevel } from '@tutoria/ai';
import { withServiceRole } from '@tutoria/db/service';
import { monthWindow } from '../lib/month.ts';
import { notifyGuardians } from '../lib/notifications.ts';
import { dbUsageRepository } from '../modules/ai/privileged/usage-repo.ts';
import type { JobDeps } from './deps.ts';

export interface BudgetCheckResult {
  familiesOverWarning: number;
  notificationsCreated: number;
}

export async function handleUsageBudgetCheck(deps: JobDeps): Promise<BudgetCheckResult> {
  const now = deps.now();
  const { key } = monthWindow(now);
  const families = await withServiceRole(
    deps.db,
    { actor: 'worker', familyId: null, reason: 'usage.budget_check' },
    (tx) => tx.selectFrom('families').select('id').where('closed_at', 'is', null).execute(),
  );
  // One spend/budget computation for the whole API: the shared ai_usage repository (BE-AI-04).
  const usage = dbUsageRepository(deps.db, 'worker');

  let familiesOverWarning = 0;
  let notificationsCreated = 0;
  for (const row of families) {
    const state = await usage.getBudgetState(row.id, now);
    const level = budgetLevel(state);
    if (level === 'ok') continue;
    familiesOverWarning += 1;
    const created = await withServiceRole(
      deps.db,
      { actor: 'worker', familyId: row.id, reason: 'usage.budget_check' },
      (tx, scope) =>
        notifyGuardians(tx, {
          familyId: scope.familyId ?? '',
          type: 'budget_warning',
          dedupeKey: `budget_warning:${row.id}:${key}`,
          data: { month: key, level },
          scheduledFor: now,
        }),
    );
    notificationsCreated += created;
    if (created > 0) {
      deps.logger.warn(
        {
          familyId: row.id,
          month: key,
          level,
          spentUsd: state.spentUsd,
          budgetUsd: state.budgetUsd,
        },
        'usage.budget_warning',
      );
    }
  }
  const result = { familiesOverWarning, notificationsCreated };
  deps.logger.info(result, 'usage.budget_check done');
  return result;
}
