import { budgetLevel } from '@tutoria/ai';
import type { ApiDeps } from '../../deps.ts';
import { AppError } from '../../lib/errors.ts';

/**
 * Request-time budget gate [BE-AI-04]: new AI work is refused with `AI_BUDGET_EXCEEDED` once the
 * family's monthly spend reached its budget, before files are uploaded or jobs are queued.
 */
export async function requireAiBudget(api: ApiDeps, familyId: string): Promise<void> {
  const state = await api.aiUsage.getBudgetState(familyId, api.now());
  if (budgetLevel(state) === 'exceeded') {
    api.logger.info({ familyId }, 'ai budget exceeded: request refused');
    throw new AppError('AI_BUDGET_EXCEEDED', undefined, 'AI budget exceeded');
  }
}
