import { AiError } from './errors.ts';
import type { AiFeature, BudgetPolicy } from './features.ts';
import type { AiLogger } from './logger.ts';

/** One `ai_usage` row [BE-AI-02]. Ids and numbers only. */
export interface AiUsageRecord {
  familyId: string | null;
  studentId: string | null;
  feature: AiFeature;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
  requestId: string | null;
  createdAt: Date;
}

export interface FamilyBudgetState {
  /** Spend in the current calendar month (`family_ai_spend_month`). */
  spentUsd: number;
  /** `families.ai_monthly_budget_usd`. */
  budgetUsd: number;
}

/**
 * Persistence for usage metering, implemented in apps/api with the service role (ai_usage is
 * service-only, DB-12/§RLS) and always filtered by `family_id`. Injected so packages/ai has no
 * DB dependency and tests use an in-memory fake.
 */
export interface AiUsageRepository {
  getBudgetState(familyId: string, at: Date): Promise<FamilyBudgetState>;
  record(row: AiUsageRecord): Promise<void>;
}

export type BudgetLevel = 'ok' | 'warning' | 'exceeded';

/** BE-AI-04 thresholds: notify at 80%, block new work at 100%. */
export const BUDGET_WARNING_RATIO = 0.8;

export function budgetLevel(state: FamilyBudgetState): BudgetLevel {
  if (state.budgetUsd <= 0) return 'exceeded';
  const ratio = state.spentUsd / state.budgetUsd;
  if (ratio >= 1) return 'exceeded';
  if (ratio >= BUDGET_WARNING_RATIO) return 'warning';
  return 'ok';
}

/**
 * Throws `AI_BUDGET_EXCEEDED` when the policy is `enforce` and the family is at/over budget.
 * Calls without a family (platform-level work such as evals) are not budgeted.
 */
export async function assertWithinBudget(
  repo: AiUsageRepository,
  logger: AiLogger,
  args: {
    feature: AiFeature;
    familyId: string | null;
    studentId: string | null;
    policy: BudgetPolicy;
    at: Date;
  },
): Promise<void> {
  if (args.familyId === null || args.policy !== 'enforce') return;
  const state = await repo.getBudgetState(args.familyId, args.at);
  if (budgetLevel(state) === 'exceeded') {
    logger.warn(
      {
        feature: args.feature,
        familyId: args.familyId,
        studentId: args.studentId,
        spentUsd: state.spentUsd,
        budgetUsd: state.budgetUsd,
      },
      'ai.budget.exceeded',
    );
    throw new AiError('AI_BUDGET_EXCEEDED', 'budget_exceeded', { retryable: false });
  }
}

/** Records usage; a metering failure is logged but never fails the user's request. */
export async function recordUsage(
  repo: AiUsageRepository,
  logger: AiLogger,
  row: AiUsageRecord,
): Promise<void> {
  try {
    await repo.record(row);
  } catch {
    logger.error(
      {
        feature: row.feature,
        familyId: row.familyId,
        studentId: row.studentId,
        model: row.model,
        costUsd: row.costUsd,
      },
      'ai.usage.record_failed',
    );
  }
}

/** In-memory repository for tests and the eval runner. */
export class InMemoryUsageRepository implements AiUsageRepository {
  readonly rows: AiUsageRecord[] = [];
  private readonly budgets = new Map<string, number>();

  constructor(budgets: Record<string, number> = {}) {
    for (const [familyId, usd] of Object.entries(budgets)) this.budgets.set(familyId, usd);
  }

  setBudget(familyId: string, usd: number): void {
    this.budgets.set(familyId, usd);
  }

  getBudgetState(familyId: string, at: Date): Promise<FamilyBudgetState> {
    const month = `${at.getUTCFullYear()}-${at.getUTCMonth()}`;
    const spentUsd = this.rows
      .filter(
        (r) =>
          r.familyId === familyId &&
          `${r.createdAt.getUTCFullYear()}-${r.createdAt.getUTCMonth()}` === month,
      )
      .reduce((sum, r) => sum + r.costUsd, 0);
    return Promise.resolve({ spentUsd, budgetUsd: this.budgets.get(familyId) ?? 20 });
  }

  record(row: AiUsageRecord): Promise<void> {
    this.rows.push(row);
    return Promise.resolve();
  }

  totalCostUsd(): number {
    return this.rows.reduce((sum, r) => sum + r.costUsd, 0);
  }
}
