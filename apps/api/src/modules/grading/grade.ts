// Answer grading pipeline (specs/backend.md §7). Deterministic graders from packages/engine
// first (BE-GRD-01 rules, BE-GRD-02 mathjs); open answers, justifications, procedures that do
// not parse and photos go to the LLM grader in packages/ai (BE-GRD-03), whose math is re-checked
// with mathjs. Never logs the answer, the key or the feedback.
import { gradeOpenAnswer, type AiClient, type AnswerKey } from '@tutoria/ai';
import type { AnswerInput, QuestionType } from '@tutoria/contracts';
import {
  blankMatches,
  checkMathSteps,
  gradeFillBlanks,
  gradeMatching,
  gradeMathAnswer,
  gradeMultipleChoice,
  gradeOrdering,
  gradeSingleChoice,
  gradeTrueFalse,
  looksMathematical,
  recheckLlmGrade,
  type GraderKind,
} from '@tutoria/engine';
import { AppError } from '../../lib/errors.ts';
import type { QuestionBody } from './question-body.ts';

export type SchoolLevel = 'primary' | 'secondary' | 'advanced';

/**
 * BE-GRD-01: Spanish orthography keeps accents; other subjects compare without them.
 * Configurable per subject code (`subjects.code`).
 */
export const KEEP_ACCENTS_SUBJECTS: ReadonlySet<string> = new Set(['spanish']);

export interface QuestionKey {
  answerKey: AnswerKey;
  rubric: string | null;
  explanation: string | null;
}

export interface GradeInput {
  familyId: string;
  studentId: string;
  level: SchoolLevel;
  subjectCode: string;
  type: QuestionType;
  body: QuestionBody;
  key: QuestionKey;
  input: AnswerInput;
  /** Signed URL (≤ 10 min) of the photo, when `input.kind === 'photo'`. */
  photoUrl?: string;
}

export interface GradedStep {
  ok: boolean;
  comment: string;
}

export interface GradedAnswer {
  score: number;
  correct: boolean;
  /** Shown after answering: LLM feedback, else the key's explanation. */
  feedback: string | null;
  steps: GradedStep[];
  misconceptionTags: string[];
  gradedBy: GraderKind;
  /** Stored in `answers.grading` (server-only fields are never returned before answering). */
  grading: Record<string, unknown>;
}

/** Which answer kinds a question type accepts (photos also wherever `allowPhoto`). */
const ACCEPTED: Record<QuestionType, readonly AnswerInput['kind'][]> = {
  single_choice: ['choice'],
  multiple_choice: ['choice'],
  true_false_justify: ['choice'],
  fill_blanks: ['fill'],
  ordering: ['order'],
  matching: ['match'],
  short_answer: ['text'],
  open_answer: ['text'],
  math_procedure: ['steps', 'text'],
  photo_answer: ['photo'],
};

/** VALIDATION when the answer kind or its ids do not fit the question. */
export function assertAnswerFits(type: QuestionType, body: QuestionBody, input: AnswerInput): void {
  const kinds = ACCEPTED[type];
  const photoOk = input.kind === 'photo' && body.allowPhoto;
  if (!kinds.includes(input.kind) && !photoOk) {
    throw new AppError('VALIDATION', undefined, 'Answer kind does not match the question', [
      { path: ['input', 'kind'], code: 'answer_kind_mismatch' },
    ]);
  }
  const bad = (path: string) => {
    throw new AppError('VALIDATION', undefined, 'Answer does not match the question', [
      { path: ['input', path], code: 'answer_mismatch' },
    ]);
  };
  const ids = (xs: readonly { id: string }[] | undefined) => new Set((xs ?? []).map((x) => x.id));
  if (input.kind === 'choice') {
    const options = ids(body.options);
    if (!input.optionIds.every((o) => options.has(o))) bad('optionIds');
    if (type !== 'multiple_choice' && input.optionIds.length !== 1) bad('optionIds');
  }
  if (input.kind === 'fill' && input.blanks.length !== (body.blanks ?? 0)) bad('blanks');
  if (input.kind === 'order') {
    const items = ids(body.items);
    if (input.itemIds.length !== items.size || !input.itemIds.every((i) => items.has(i))) {
      bad('itemIds');
    }
  }
  if (input.kind === 'match') {
    const left = ids(body.items);
    const right = ids(body.matchTargets);
    if (!input.pairs.every(([l, r]) => left.has(l) && right.has(r))) bad('pairs');
  }
}

const deterministic = (
  gradedBy: GraderKind,
  r: { score: number; correct: boolean },
  key: QuestionKey,
  grading: Record<string, unknown> = {},
  steps: GradedStep[] = [],
): GradedAnswer => ({
  score: r.score,
  correct: r.correct,
  feedback: key.explanation,
  steps,
  misconceptionTags: [],
  gradedBy,
  grading,
});

async function llmGrade(
  ai: AiClient,
  g: GradeInput,
  answer: { kind: 'text'; text: string } | { kind: 'image_url'; url: string },
  finalAnswer: string | null,
): Promise<GradedAnswer> {
  const result = await gradeOpenAnswer(ai, {
    familyId: g.familyId,
    studentId: g.studentId,
    level: g.level,
    question: {
      type: g.type,
      stem: g.body.stem,
      ...(g.body.options ? { options: g.body.options } : {}),
    },
    answerKey: g.key.answerKey,
    rubric: g.key.rubric,
    answer,
    // The student has answered: feedback may explain the right answer.
    revealAnswer: true,
  });
  const check = recheckLlmGrade(result, {
    keyValue: g.key.answerKey.value ?? null,
    finalAnswer,
  });
  return {
    score: check.score,
    correct: check.correct,
    feedback: result.feedback,
    steps: result.steps,
    misconceptionTags: result.misconceptionTags,
    gradedBy: 'llm',
    grading: {
      mathRecheck: {
        computations: check.computations,
        finalMatchesKey: check.finalMatchesKey,
        overridden: check.overridden,
      },
    },
  };
}

/** Grades one answer [BE-GRD-01..03]. Throws `AiError` when the LLM grader is unavailable. */
export async function gradeAnswer(ai: AiClient, g: GradeInput): Promise<GradedAnswer> {
  const k = g.key.answerKey;
  const input = g.input;

  if (input.kind === 'photo') {
    if (!g.photoUrl) throw new AppError('INTERNAL', undefined, 'photo url missing');
    return llmGrade(ai, g, { kind: 'image_url', url: g.photoUrl }, null);
  }

  switch (g.type) {
    case 'single_choice':
      if (input.kind === 'choice') {
        return deterministic(
          'rule',
          gradeSingleChoice(k.correctOptionIds?.[0] ?? '', input.optionIds),
          g.key,
        );
      }
      break;
    case 'multiple_choice':
      if (input.kind === 'choice') {
        return deterministic(
          'rule',
          gradeMultipleChoice(k.correctOptionIds ?? [], input.optionIds),
          g.key,
        );
      }
      break;
    case 'true_false_justify':
      if (input.kind === 'choice') {
        const tf = gradeTrueFalse(k.trueFalse ?? false, input.optionIds[0] === 'true');
        const justification = input.justification?.trim() ?? '';
        if (justification === '') {
          // The justification is required: the true/false part alone is half the credit.
          return deterministic('rule', { score: tf.score / 2, correct: false }, g.key, {
            trueFalseCorrect: tf.correct,
            justification: 'missing',
          });
        }
        const llm = await llmGrade(ai, g, { kind: 'text', text: justification }, null);
        return {
          ...llm,
          score: Math.round(((tf.score + llm.score) / 2) * 1000) / 1000,
          correct: tf.correct && llm.correct,
          grading: { ...llm.grading, trueFalseCorrect: tf.correct },
        };
      }
      break;
    case 'fill_blanks':
      if (input.kind === 'fill') {
        const r = gradeFillBlanks(k.blanks ?? [], input.blanks, {
          keepAccents: KEEP_ACCENTS_SUBJECTS.has(g.subjectCode),
        });
        return deterministic('rule', r, g.key, { blanks: r.blanks });
      }
      break;
    case 'ordering':
      if (input.kind === 'order') {
        return deterministic('rule', gradeOrdering(k.order ?? [], input.itemIds), g.key);
      }
      break;
    case 'matching':
      if (input.kind === 'match') {
        const keyPairs = (k.pairs ?? []).map((p) => [p.left, p.right] as const);
        return deterministic('rule', gradeMatching(keyPairs, input.pairs), g.key);
      }
      break;
    case 'short_answer':
      if (input.kind === 'text') {
        if (looksMathematical(k.value)) {
          return deterministic('math', gradeMathAnswer(k.value, input.text), g.key);
        }
        const accepted = k.value ?? null;
        const opts = { keepAccents: KEEP_ACCENTS_SUBJECTS.has(g.subjectCode) };
        if (accepted !== null && blankMatches(accepted, input.text, opts)) {
          return deterministic('rule', { score: 1, correct: true }, g.key);
        }
        return llmGrade(ai, g, { kind: 'text', text: input.text }, null);
      }
      break;
    case 'math_procedure': {
      const steps =
        input.kind === 'steps'
          ? input.steps.filter((s) => s.trim() !== '')
          : input.kind === 'text'
            ? input.text.split('\n').filter((s) => s.trim() !== '')
            : [];
      const expected = looksMathematical(k.value) ? k.value : undefined;
      const check = checkMathSteps({ steps, ...(expected ? { expected } : {}) });
      const allParse = steps.length > 0 && check.steps.every((s) => s.reason !== 'parse_error');
      if (allParse && expected !== undefined) {
        const ok = check.steps.filter((s) => s.ok).length;
        const clean = check.firstErrorIndex === null;
        const score = check.finalCorrect
          ? clean
            ? 1
            : 0.7
          : Math.round((ok / steps.length) * 0.5 * 1000) / 1000;
        return deterministic(
          'math',
          { score, correct: check.finalCorrect === true && clean },
          g.key,
          { firstErrorIndex: check.firstErrorIndex, finalCorrect: check.finalCorrect },
          check.steps.map((s) => ({ ok: s.ok, comment: '' })),
        );
      }
      return llmGrade(ai, g, { kind: 'text', text: steps.join('\n') }, steps.at(-1) ?? null);
    }
    case 'open_answer':
      if (input.kind === 'text') return llmGrade(ai, g, { kind: 'text', text: input.text }, null);
      break;
    case 'photo_answer':
      break;
  }
  throw new AppError('VALIDATION', undefined, 'Answer kind does not match the question', [
    { path: ['input', 'kind'], code: 'answer_kind_mismatch' },
  ]);
}
