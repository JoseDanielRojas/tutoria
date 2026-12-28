// Student turn input (§6.1): which inputs answer the pending question, which text is free text
// (safety screen, frustration lengths) and how the input reads in the model conversation.
import type { QuestionType, TurnInput, UiQuestion } from '@tutoria/contracts';
import { AppError } from '../../lib/errors.ts';

export type AnswerInput = Extract<
  TurnInput,
  { kind: 'choice' | 'fill' | 'order' | 'match' | 'steps' | 'photo' | 'text' }
>;

/** Input kinds that can answer each question type. */
const ACCEPTS: Readonly<Record<QuestionType, readonly TurnInput['kind'][]>> = {
  single_choice: ['choice'],
  multiple_choice: ['choice'],
  true_false_justify: ['choice'],
  fill_blanks: ['fill'],
  ordering: ['order'],
  matching: ['match'],
  short_answer: ['text', 'photo'],
  open_answer: ['text', 'photo'],
  math_procedure: ['steps', 'text', 'photo'],
  photo_answer: ['photo'],
};

function invalid(code: string): AppError {
  return new AppError('VALIDATION', undefined, 'Invalid turn input', [{ path: ['input'], code }]);
}

/**
 * Whether this input answers the pending question. Structured answers must target the pending
 * question (else `VALIDATION question_not_pending`). Free text answers a pending typed-answer
 * question (`short_answer`, `open_answer`, `math_procedure`); otherwise it is a chat message.
 */
export function answeredQuestion(input: TurnInput, pending: UiQuestion | null): UiQuestion | null {
  switch (input.kind) {
    case 'start':
    case 'help':
      return null;
    case 'text':
      return pending && ACCEPTS[pending.type].includes('text') ? pending : null;
    case 'photo':
      if (input.questionId === undefined) return null;
      break;
    default:
      break;
  }
  const questionId = 'questionId' in input ? input.questionId : undefined;
  if (!pending || questionId !== pending.questionId) throw invalid('question_not_pending');
  if (!ACCEPTS[pending.type].includes(input.kind)) throw invalid('input_kind_mismatch');
  return pending;
}

/** Free text the student typed in this input (safety pre-screen, BE-SAF-01). */
export function freeTextOf(input: TurnInput): string | null {
  switch (input.kind) {
    case 'text':
      return input.text;
    case 'choice':
      return input.justification ?? null;
    case 'steps':
      return input.steps.join('\n');
    default:
      return null;
  }
}

/** `session_messages.content` of the student message. */
export function storedContentOf(input: TurnInput): string {
  return input.kind === 'text' ? input.text : '';
}

const optionText = (q: UiQuestion | null, id: string): string => {
  const all = [...(q?.options ?? []), ...(q?.items ?? []), ...(q?.matchTargets ?? [])];
  const found = all.find((o) => o.id === id);
  return found ? `${id} (${found.text})` : id;
};

/** How the student turn reads in the model conversation (`llm_content` of the message). */
export function renderForModel(input: TurnInput, question: UiQuestion | null): string {
  switch (input.kind) {
    case 'start':
      return '(The student opened the session.)';
    case 'text':
      return input.text;
    case 'help':
      return `(The student pressed the help button "${input.action}".)`;
    case 'choice': {
      const picked = input.optionIds.map((id) => optionText(question, id)).join(', ');
      const why = input.justification ? `\nJustification: ${input.justification}` : '';
      return `(Answer to the question: ${picked})${why}`;
    }
    case 'fill':
      return `(Answer to the question, blanks in order: ${input.blanks.map((b) => `"${b}"`).join(', ')})`;
    case 'order':
      return `(Answer to the question, order: ${input.itemIds.map((id) => optionText(question, id)).join(' → ')})`;
    case 'match':
      return `(Answer to the question, pairs: ${input.pairs
        .map(([l, r]) => `${optionText(question, l)} = ${optionText(question, r)}`)
        .join('; ')})`;
    case 'steps':
      return `(Answer to the question, steps:)\n${input.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`;
    case 'photo':
      return '(The student sent a photo of their handwritten work.)';
  }
}
