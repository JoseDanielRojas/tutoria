// Rule graders (specs/backend.md §7, BE-GRD-01). Pure and deterministic.
// Open answers, justifications, procedures and photos go to the LLM grader (BE-GRD-03),
// which lives outside this package.
import type { QuestionType } from '../enums.ts';
import { mathEquivalent } from './math.ts';

export interface GradeResult {
  correct: boolean;
  /** 0..1 */
  score: number;
}

/** answers.graded_by / grader_kind */
export type GraderKind = 'rule' | 'math' | 'llm';

const sameSet = (a: readonly string[], b: readonly string[]): boolean => {
  const sa = new Set(a);
  const sb = new Set(b);
  return sa.size === sb.size && [...sa].every((x) => sb.has(x));
};

const result = (score: number): GradeResult => {
  const s = Math.min(1, Math.max(0, score));
  return { correct: s === 1, score: s };
};

/** single_choice: exactly the key option. */
export const gradeSingleChoice = (keyOptionId: string, optionIds: readonly string[]): GradeResult =>
  result(optionIds.length === 1 && optionIds[0] === keyOptionId ? 1 : 0);

/**
 * multiple_choice: correct only with exactly the key set. Partial score =
 * (right picks − wrong picks) / key size, floored at 0.
 */
export const gradeMultipleChoice = (
  keyOptionIds: readonly string[],
  optionIds: readonly string[],
): GradeResult => {
  const key = new Set(keyOptionIds);
  if (key.size === 0) return result(optionIds.length === 0 ? 1 : 0);
  const picked = new Set(optionIds);
  const hits = [...picked].filter((o) => key.has(o)).length;
  const misses = picked.size - hits;
  if (sameSet(keyOptionIds, optionIds)) return result(1);
  return { correct: false, score: Math.max(0, (hits - misses) / key.size) };
};

/** true_false_justify: the true/false part only; the justification is graded by the LLM. */
export const gradeTrueFalse = (key: boolean, answer: boolean): GradeResult =>
  result(key === answer ? 1 : 0);

export interface TextNormalization {
  /** Keep accents (Spanish orthography questions). Default false. */
  keepAccents?: boolean;
  /** Keep letter case. Default false. */
  caseSensitive?: boolean;
}

/**
 * BE-GRD-01 normalization for typed text: trim, collapse whitespace, case-fold and (unless
 * `keepAccents`) strip diacritics. "ñ" is a distinct Spanish letter and is always kept.
 */
export const normalizeText = (raw: string, opts: TextNormalization = {}): string => {
  let s = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
  // Ignore trailing sentence punctuation.
  s = s.replace(/[.,;:!?¡¿]+$/u, '').replace(/^[¡¿]+/u, '');
  if (!opts.caseSensitive) s = s.toLocaleLowerCase('es');
  if (!opts.keepAccents) {
    s = s
      .replace(/ñ/g, '\uE000')
      .replace(/Ñ/g, '\uE001')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/\uE000/g, 'ñ')
      .replace(/\uE001/g, 'Ñ')
      .normalize('NFC');
  }
  return s;
};

const NUMERIC = /^[-−]?\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?$/;

/** One blank: any accepted alternative matches after normalization; numbers compare by value. */
export const blankMatches = (
  accepted: string | readonly string[],
  answer: string,
  opts: TextNormalization = {},
): boolean => {
  const alternatives = typeof accepted === 'string' ? [accepted] : accepted;
  const given = normalizeText(answer, opts);
  return alternatives.some((alt) => {
    if (normalizeText(alt, opts) === given) return true;
    const a = alt.trim();
    const b = answer.trim();
    return NUMERIC.test(a) && NUMERIC.test(b) && mathEquivalent(a, b).equivalent;
  });
};

export interface FillBlanksResult extends GradeResult {
  blanks: boolean[];
}

/** fill_blanks: score = fraction of blanks right; correct when all are. */
export const gradeFillBlanks = (
  key: readonly (string | readonly string[])[],
  answers: readonly string[],
  opts: TextNormalization = {},
): FillBlanksResult => {
  const blanks = key.map((accepted, i) => blankMatches(accepted, answers[i] ?? '', opts));
  const right = blanks.filter(Boolean).length;
  return { ...result(key.length === 0 ? 1 : right / key.length), blanks };
};

/** ordering: score = fraction of items in the right position; correct when all are. */
export const gradeOrdering = (
  keyItemIds: readonly string[],
  itemIds: readonly string[],
): GradeResult => {
  if (keyItemIds.length === 0) return result(itemIds.length === 0 ? 1 : 0);
  if (!sameSet(keyItemIds, itemIds) || itemIds.length !== keyItemIds.length) {
    return { correct: false, score: 0 };
  }
  const right = keyItemIds.filter((id, i) => itemIds[i] === id).length;
  return result(right / keyItemIds.length);
};

/**
 * matching: pairs [left, right]. Score = fraction of key pairs matched (each left counted once,
 * first answer wins); correct only when every key pair matches and nothing extra was paired.
 */
export const gradeMatching = (
  keyPairs: readonly (readonly [string, string])[],
  pairs: readonly (readonly [string, string])[],
): GradeResult => {
  if (keyPairs.length === 0) return result(pairs.length === 0 ? 1 : 0);
  const given = new Map<string, string>();
  for (const [l, r] of pairs) if (!given.has(l)) given.set(l, r);
  const right = keyPairs.filter(([l, r]) => given.get(l) === r).length;
  const extra = [...given.keys()].filter((l) => !keyPairs.some(([kl]) => kl === l)).length;
  const score = right / keyPairs.length;
  return { correct: score === 1 && extra === 0 && pairs.length === keyPairs.length, score };
};

/** BE-GRD-02 for a final answer: any accepted expression is equivalent. */
export const gradeMathAnswer = (
  accepted: string | readonly string[],
  answer: string,
  opts: { requireReducedFraction?: boolean } = {},
): GradeResult => {
  const alternatives = typeof accepted === 'string' ? [accepted] : accepted;
  return result(alternatives.some((alt) => mathEquivalent(alt, answer, opts).equivalent) ? 1 : 0);
};

/**
 * Which grader handles a question type. `short_answer` uses the math grader when its key is
 * mathematical, else the LLM. `true_false_justify` and `math_procedure` are graded in two parts:
 * this returns the deterministic part; the justification/procedure goes to the LLM (BE-GRD-03).
 */
export const graderKindFor = (type: QuestionType, opts: { mathKey?: boolean } = {}): GraderKind => {
  switch (type) {
    case 'single_choice':
    case 'multiple_choice':
    case 'true_false_justify':
    case 'fill_blanks':
    case 'ordering':
    case 'matching':
      return 'rule';
    case 'math_procedure':
      return 'math';
    case 'short_answer':
      return opts.mathKey ? 'math' : 'llm';
    case 'open_answer':
    case 'photo_answer':
      return 'llm';
  }
};
