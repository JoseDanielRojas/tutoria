// Deterministic grading of session answers (specs/backend.md §7, BE-GRD-01, BE-GRD-02) with the
// engine graders, and the mathjs re-check of LLM grades (BE-GRD-03). Pure: no I/O.
import type { AnswerKey } from '@tutoria/ai';
import type { QuestionType } from '@tutoria/contracts';
import {
  checkMathSteps,
  gradeFillBlanks,
  gradeMatching,
  gradeMathAnswer,
  gradeMultipleChoice,
  gradeOrdering,
  gradeSingleChoice,
  gradeTrueFalse,
  mathEquivalent,
  parseMath,
  type GraderKind,
} from '@tutoria/engine';
import type { AnswerInput } from './input.ts';

export interface DeterministicGrade {
  kind: 'graded';
  correct: boolean;
  score: number;
  gradedBy: GraderKind;
  /** Stored in `answers.grading` (per-step checks...). */
  details: Record<string, unknown>;
}

/** The answer (or part of it) needs the LLM grader. */
export interface NeedsLlm {
  kind: 'llm';
  /** Text sent to the LLM grader (null for a photo). */
  text: string | null;
  /** Deterministic part already graded (true/false part of `true_false_justify`). */
  partial: DeterministicGrade | null;
}

const graded = (
  correct: boolean,
  score: number,
  gradedBy: GraderKind,
  details: Record<string, unknown> = {},
): DeterministicGrade => ({ kind: 'graded', correct, score, gradedBy, details });

/** A key value that mathjs can parse: compare with the math grader, never the model alone. */
export const isMathKey = (value: string | undefined): value is string =>
  value !== undefined && value.trim() !== '' && parseMath(value) !== null;

/**
 * Grades what can be graded without a model. Inputs were already checked against the question
 * type (`answeredQuestion`). Missing key parts grade as incorrect (never as correct).
 */
export function gradeDeterministic(
  type: QuestionType,
  key: AnswerKey,
  input: AnswerInput,
): DeterministicGrade | NeedsLlm {
  switch (input.kind) {
    case 'choice': {
      if (type === 'true_false_justify') {
        const answer = input.optionIds[0];
        const tf =
          key.trueFalse === undefined || (answer !== 'true' && answer !== 'false')
            ? graded(false, 0, 'rule')
            : {
                ...gradeTrueFalse(key.trueFalse, answer === 'true'),
                kind: 'graded' as const,
                gradedBy: 'rule' as const,
                details: {},
              };
        // The justification is graded by the LLM (BE-GRD-01); without one the answer is incomplete.
        if (input.justification === undefined)
          return graded(false, tf.score * 0.5, 'rule', { justification: 'missing' });
        return { kind: 'llm', text: input.justification, partial: tf };
      }
      const keyIds = key.correctOptionIds ?? [];
      const r =
        type === 'single_choice'
          ? gradeSingleChoice(keyIds[0] ?? '', input.optionIds)
          : gradeMultipleChoice(keyIds, input.optionIds);
      return graded(keyIds.length > 0 && r.correct, keyIds.length > 0 ? r.score : 0, 'rule');
    }
    case 'fill': {
      const r = gradeFillBlanks(key.blanks ?? [], input.blanks);
      const ok = (key.blanks ?? []).length > 0;
      return graded(ok && r.correct, ok ? r.score : 0, 'rule', { blanks: r.blanks });
    }
    case 'order': {
      const r = gradeOrdering(key.order ?? [], input.itemIds);
      const ok = (key.order ?? []).length > 0;
      return graded(ok && r.correct, ok ? r.score : 0, 'rule');
    }
    case 'match': {
      const pairs = (key.pairs ?? []).map((p) => [p.left, p.right] as const);
      const r = gradeMatching(pairs, input.pairs);
      return graded(pairs.length > 0 && r.correct, pairs.length > 0 ? r.score : 0, 'rule');
    }
    case 'steps': {
      if (!isMathKey(key.value))
        return { kind: 'llm', text: input.steps.join('\n'), partial: null };
      const r = checkMathSteps({ steps: input.steps, expected: key.value });
      const okSteps = r.steps.filter((s) => s.ok).length;
      const correct = r.finalCorrect === true && r.firstErrorIndex === null;
      const score = r.finalCorrect
        ? r.firstErrorIndex === null
          ? 1
          : 0.7
        : (0.5 * okSteps) / Math.max(1, r.steps.length);
      return graded(correct, score, 'math', { steps: r.steps, firstErrorIndex: r.firstErrorIndex });
    }
    case 'text': {
      if ((type === 'short_answer' || type === 'math_procedure') && isMathKey(key.value)) {
        const r = gradeMathAnswer(key.value, input.text);
        return graded(r.correct, r.score, 'math');
      }
      return { kind: 'llm', text: input.text, partial: null };
    }
    case 'photo':
      return { kind: 'llm', text: null, partial: null };
  }
}

/**
 * BE-GRD-03: arithmetic the LLM grader read in the answer (`"3*4=12"`) is re-checked with mathjs.
 * Returns the statements that are false; a non-parseable statement is ignored.
 */
export function falseArithmetic(computedValues: readonly string[]): string[] {
  return computedValues.filter((statement) => {
    const parts = statement.split('=');
    if (parts.length !== 2) return false;
    const [lhs = '', rhs = ''] = parts;
    const check = mathEquivalent(lhs, rhs);
    return check.reason !== 'parse_error' && !check.equivalent;
  });
}

/** Combines the LLM grade with the deterministic re-check and the deterministic part. */
export function combineLlmGrade(
  llm: { correct: boolean; score: number },
  partial: DeterministicGrade | null,
  wrongArithmetic: readonly string[],
): { correct: boolean; score: number } {
  let correct = llm.correct;
  let score = llm.score;
  if (wrongArithmetic.length > 0) {
    correct = false;
    score = Math.min(score, 0.5);
  }
  if (partial) {
    correct = correct && partial.correct;
    score = (score + partial.score) / 2;
  }
  return { correct, score: Math.min(1, Math.max(0, score)) };
}
