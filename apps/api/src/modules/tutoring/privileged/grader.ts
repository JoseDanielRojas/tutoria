// Inline grading of a session answer (specs/backend.md §6.5 step 2, §7). Service role, actor
// `grader`: the only reader of `question_keys` (DB-12) and writer of `answers` grading fields
// (DB-15). Every query is filtered by family_id and by the student that owns the question.
import { AnswerKey, gradeOpenAnswer, type AiClient, type BudgetPolicy } from '@tutoria/ai';
import type { QuestionType, UiQuestion } from '@tutoria/contracts';
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import type { GraderKind } from '@tutoria/engine';
import { translate, type Locale } from '@tutoria/i18n';
import { AppError } from '../../../lib/errors.ts';
import { combineLlmGrade, falseArithmetic, gradeDeterministic } from '../grading.ts';
import type { AnswerInput } from '../input.ts';

export interface GradeAnswerArgs {
  familyId: string;
  studentId: string;
  sessionId: string;
  level: 'primary' | 'secondary' | 'advanced';
  locale: Locale;
  question: UiQuestion;
  input: AnswerInput;
  /** Signed URL + storage path when the answer is a photo. */
  photo: { url: string; path: string } | null;
  budget: BudgetPolicy;
  at: Date;
}

export interface GradedAnswer {
  answerId: string;
  questionId: string;
  objectiveId: string;
  difficulty: 1 | 2 | 3;
  correct: boolean;
  score: number;
  feedback: string;
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

function feedbackFor(correct: boolean, score: number, locale: Locale): string {
  if (correct) return translate('tutor.grading.correct', {}, locale);
  return translate(score >= 0.5 ? 'tutor.grading.partial' : 'tutor.grading.incorrect', {}, locale);
}

/** What the student sent, as stored in `answers.response` (no `kind` noise for the readers). */
function responseOf(input: AnswerInput, photoPath: string | null): Record<string, unknown> {
  switch (input.kind) {
    case 'choice':
      return {
        optionIds: input.optionIds,
        ...(input.justification === undefined ? {} : { justification: input.justification }),
      };
    case 'fill':
      return { blanks: input.blanks };
    case 'order':
      return { order: input.itemIds };
    case 'match':
      return { pairs: input.pairs };
    case 'steps':
      return { steps: input.steps };
    case 'text':
      return { text: input.text };
    case 'photo':
      return { photoPath };
  }
}

/** Grades the answer to a pending session question and stores it in `answers`. */
export async function gradeSessionAnswer(
  db: Db,
  ai: AiClient,
  args: GradeAnswerArgs,
): Promise<GradedAnswer> {
  const scope = { actor: 'grader', familyId: args.familyId, reason: 'tutor.grade' } as const;
  const loaded = await withServiceRole(db, scope, async (tx, s) => {
    const familyId = s.familyId ?? '';
    const question = await tx
      .selectFrom('questions')
      .select(['id', 'type', 'difficulty', 'objective_id'])
      .where('id', '=', args.question.questionId)
      .where('family_id', '=', familyId)
      .where('student_id', '=', args.studentId)
      .executeTakeFirst();
    const key = await tx
      .selectFrom('question_keys')
      .select(['answer_key', 'rubric'])
      .where('question_id', '=', args.question.questionId)
      .where('family_id', '=', familyId)
      .executeTakeFirst();
    return question && key ? { question, key } : null;
  });
  if (!loaded) throw new AppError('NOT_FOUND', undefined, 'Question not found');
  const answerKey = AnswerKey.parse(loaded.key.answer_key);
  const rubric = typeof loaded.key.rubric === 'string' ? loaded.key.rubric : null;
  const type: QuestionType = loaded.question.type;

  let correct: boolean;
  let score: number;
  let gradedBy: GraderKind;
  let feedback: string;
  let details: Record<string, unknown>;
  const det = gradeDeterministic(type, answerKey, args.input);
  if (det.kind === 'graded') {
    ({ correct, score, gradedBy, details } = det);
    feedback = feedbackFor(correct, score, args.locale);
  } else {
    const answer =
      det.text === null
        ? args.photo
          ? { kind: 'image_url' as const, url: args.photo.url }
          : null
        : { kind: 'text' as const, text: det.text };
    if (!answer) throw new AppError('VALIDATION', undefined, 'Photo unavailable');
    const llm = await gradeOpenAnswer(ai, {
      familyId: args.familyId,
      studentId: args.studentId,
      budget: args.budget,
      level: args.level,
      question: {
        type,
        stem: args.question.stem,
        ...(args.question.options ? { options: args.question.options } : {}),
      },
      answerKey,
      rubric,
      answer,
      revealAnswer: false,
    });
    const wrong = falseArithmetic(llm.computedValues);
    ({ correct, score } = combineLlmGrade(llm, det.partial, wrong));
    gradedBy = 'llm';
    feedback = llm.feedback;
    details = {
      steps: llm.steps,
      misconceptionTags: llm.misconceptionTags,
      ...(wrong.length > 0 ? { arithmeticRecheck: 'failed' } : {}),
      ...(det.partial ? { deterministicPart: { score: det.partial.score } } : {}),
    };
  }
  score = round3(score);

  const answerId = await withServiceRole(db, scope, async (tx, s) => {
    const row = await tx
      .insertInto('answers')
      .values({
        family_id: s.familyId ?? '',
        student_id: args.studentId,
        question_id: args.question.questionId,
        session_id: args.sessionId,
        response: JSON.stringify(responseOf(args.input, args.photo?.path ?? null)),
        photo_path: args.photo?.path ?? null,
        score,
        is_correct: correct,
        feedback,
        grading: JSON.stringify(details),
        graded_by: gradedBy,
        answered_at: args.at,
        graded_at: args.at,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  });

  return {
    answerId,
    questionId: args.question.questionId,
    objectiveId: loaded.question.objective_id,
    difficulty: loaded.question.difficulty === 3 ? 3 : loaded.question.difficulty === 2 ? 2 : 1,
    correct,
    score,
    feedback,
  };
}
