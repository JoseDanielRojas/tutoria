// BE-GRD-03: math results inside an LLM grade are re-checked with mathjs. The model never has
// the last word on arithmetic: a wrong computation or a wrong final value overrides its verdict.
import { mathEquivalent, parseMath } from './math.ts';

/** The part of an LLM grade the re-check reads (packages/ai `GradeResult`). */
export interface LlmVerdict {
  correct: boolean;
  /** 0..1 */
  score: number;
  /** Statements the student made, e.g. "3/4 + 1/8 = 7/8". */
  computedValues: readonly string[];
}

export interface ComputationCheck {
  index: number;
  /** null when the statement could not be parsed as "<expr> = <expr>" (not re-checked). */
  ok: boolean | null;
}

export interface RecheckResult {
  correct: boolean;
  score: number;
  computations: ComputationCheck[];
  /** Final value vs the key, or null when there was nothing to compare. */
  finalMatchesKey: boolean | null;
  /** True when the mathjs re-check changed the model's verdict. */
  overridden: boolean;
}

/** Highest score an answer can keep when mathjs finds an error the model accepted. */
export const MATH_ERROR_SCORE_CAP = 0.5;

/** Checks one "lhs = rhs" statement (the last "=" splits chains like "a = b = c" pairwise). */
const checkStatement = (statement: string): boolean | null => {
  const parts = statement.split('=').map((p) => p.trim());
  if (parts.length < 2 || parts.some((p) => p === '')) return null;
  for (let i = 0; i + 1 < parts.length; i++) {
    const a = parts[i] ?? '';
    const b = parts[i + 1] ?? '';
    if (parseMath(a) === null || parseMath(b) === null) return null;
    // Pure expressions only: "x = 5" style lines are steps, not computations to verify.
    if (/[a-zA-Z]/.test(a.replace(/sqrt|pi|sen|sin|cos|tan|log|ln/g, ''))) return null;
    if (!mathEquivalent(a, b).equivalent) return false;
  }
  return true;
};

/** A value worth comparing with mathjs: parses and has a digit ("Costa Rica" parses as a product). */
export const looksMathematical = (value: string | null | undefined): value is string =>
  typeof value === 'string' && /\d/.test(value) && parseMath(value) !== null;

/**
 * Re-checks an LLM grade. `keyValue` is the expected value from the answer key (math questions);
 * `finalAnswer` is the student's final value (last step or the whole short answer). Both optional.
 */
export const recheckLlmGrade = (
  verdict: LlmVerdict,
  opts: { keyValue?: string | null; finalAnswer?: string | null } = {},
): RecheckResult => {
  const computations = verdict.computedValues.map((s, index) => ({
    index,
    ok: checkStatement(s),
  }));
  const anyWrong = computations.some((c) => c.ok === false);
  let finalMatchesKey: boolean | null = null;
  const { keyValue, finalAnswer } = opts;
  if (looksMathematical(keyValue) && looksMathematical(finalAnswer)) {
    finalMatchesKey = mathEquivalent(keyValue, finalAnswer).equivalent;
  }
  let { correct, score } = verdict;
  score = Math.min(1, Math.max(0, score));
  let overridden = false;
  if ((anyWrong || finalMatchesKey === false) && correct) {
    correct = false;
    score = Math.min(score, MATH_ERROR_SCORE_CAP);
    overridden = true;
  }
  // Never upgraded: a right value with reasoning the rubric rejects stays as the model graded it.
  return { correct, score, computations, finalMatchesKey, overridden };
};
