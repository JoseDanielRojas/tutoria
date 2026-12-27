import type { ModelRole } from './models.ts';

/** `ai_usage.feature` values (supabase migration comment) plus `eval` for eval-suite runs. */
export type AiFeature =
  | 'tutor_turn'
  | 'extract'
  | 'classify'
  | 'grade'
  | 'plan'
  | 'summarize'
  | 'embed'
  | 'safety'
  | 'eval';

/** Default model role per Claude feature (BE-AI-01). `embed` uses Voyage, not Claude. */
export const FEATURE_ROLE: Readonly<Record<Exclude<AiFeature, 'embed'>, ModelRole>> = {
  tutor_turn: 'TUTOR',
  grade: 'GRADER',
  extract: 'EXTRACT',
  classify: 'CLASSIFY',
  safety: 'CLASSIFY',
  summarize: 'SUMMARIZE',
  plan: 'CLASSIFY',
  eval: 'GRADER',
};

/**
 * How a call treats the family's monthly budget (BE-AI-04).
 * - `enforce`: refuse with `AI_BUDGET_EXCEEDED` once spend ≥ budget.
 * - `in_progress_session`: a session that already started may finish, so the call goes through
 *   (usage is still recorded).
 * - `exempt`: never blocked. Used for the safety pre-screen: child safety must not depend on
 *   the family's AI budget.
 */
export type BudgetPolicy = 'enforce' | 'in_progress_session' | 'exempt';

export const DEFAULT_BUDGET_POLICY: Readonly<Record<AiFeature, BudgetPolicy>> = {
  tutor_turn: 'enforce',
  grade: 'enforce',
  extract: 'enforce',
  classify: 'enforce',
  summarize: 'enforce',
  plan: 'enforce',
  embed: 'enforce',
  safety: 'exempt',
  eval: 'exempt',
};
