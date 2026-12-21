// `questions.body` (DB-12): the client-safe part of a question, written by `splitQuestion`
// (packages/ai). Parsed with Zod on read so a malformed row can never reach the client.
import { QuestionType, type AssessmentQuestion } from '@tutoria/contracts';
import { z } from 'zod';

const Option = z.object({ id: z.string(), text: z.string() });

export const QuestionBody = z.object({
  type: QuestionType,
  stem: z.string(),
  options: z.array(Option).optional(),
  blanks: z.number().int().optional(),
  items: z.array(Option).optional(),
  matchTargets: z.array(Option).optional(),
  difficulty: z.number().int().min(1).max(3),
  allowPhoto: z.boolean(),
});
export type QuestionBody = z.infer<typeof QuestionBody>;

/** Text answers can be dictated (FE dictation button). */
const DICTATION_TYPES: ReadonlySet<QuestionType> = new Set([
  'true_false_justify',
  'short_answer',
  'open_answer',
]);

export function toAssessmentQuestion(row: {
  questionId: string;
  position: number;
  objectiveId: string;
  type: QuestionType;
  difficulty: number;
  body: unknown;
}): AssessmentQuestion {
  const body = QuestionBody.parse(row.body);
  return {
    questionId: row.questionId,
    position: row.position,
    objectiveId: row.objectiveId,
    type: row.type,
    stem: body.stem,
    ...(body.options ? { options: body.options } : {}),
    ...(body.blanks === undefined ? {} : { blanks: body.blanks }),
    ...(body.items ? { items: body.items } : {}),
    ...(body.matchTargets ? { matchTargets: body.matchTargets } : {}),
    difficulty: row.difficulty,
    allowPhoto: body.allowPhoto,
    allowDictation: DICTATION_TYPES.has(row.type),
  };
}
