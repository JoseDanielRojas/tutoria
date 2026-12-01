// Assessments and grading (specs/backend.md §4 Assessments, §7 BE-GRD-01..07).
// Contract change: reviewed by both developers (CLAUDE.md).
//
// BE-TUT-05 / DB-12: no schema a client receives before answering has answer fields. Answer keys,
// rubrics and model answers stay in `question_keys` on the server. Output schemas are plain
// `z.object` (unknown keys are stripped when the API parses its response), so a stray server field
// cannot reach the app.
import { z } from 'zod';
import { Id, IsoDateTime } from '../m1/common.ts';

/** DB `question_type`. */
export const QuestionType = z.enum([
  'single_choice',
  'multiple_choice',
  'true_false_justify',
  'short_answer',
  'open_answer',
  'fill_blanks',
  'ordering',
  'matching',
  'math_procedure',
  'photo_answer',
]);
export type QuestionType = z.infer<typeof QuestionType>;

/** DB `assessment_mode`: practice (feedback per question) or mock exam (results at submit). */
export const AssessmentMode = z.enum(['practice', 'mock_exam']);
export type AssessmentMode = z.infer<typeof AssessmentMode>;

/** DB `assessment_status`. */
export const AssessmentStatus = z.enum(['in_progress', 'submitted', 'graded', 'abandoned']);
export type AssessmentStatus = z.infer<typeof AssessmentStatus>;

/** DB `mastery_status`. */
export const MasteryStatus = z.enum(['not_seen', 'in_progress', 'needs_reinforcement', 'mastered']);
export type MasteryStatus = z.infer<typeof MasteryStatus>;

/** Mock exam timer bounds (BE-GRD-05 "optional timer"). */
export const MIN_TIME_LIMIT_SECONDS = 60;
export const MAX_TIME_LIMIT_SECONDS = 3 * 60 * 60;

/**
 * `POST /v1/assessments` (student). `eventId` (BE-GRD-06): the calendar exam the mock prepares
 * for; its evaluated topics are included and `topicId` must be one of them. `timeLimitSeconds`
 * only for `mock_exam`.
 */
export const CreateAssessmentRequest = z
  .object({
    studentId: Id,
    topicId: Id,
    mode: AssessmentMode,
    eventId: Id.optional(),
    timeLimitSeconds: z
      .number()
      .int()
      .min(MIN_TIME_LIMIT_SECONDS)
      .max(MAX_TIME_LIMIT_SECONDS)
      .optional(),
  })
  .strict()
  .refine((v) => v.mode === 'mock_exam' || v.timeLimitSeconds === undefined, {
    path: ['timeLimitSeconds'],
    message: 'Only mock exams have a timer',
  });
export type CreateAssessmentRequest = z.infer<typeof CreateAssessmentRequest>;

const ChoiceOption = z.object({ id: z.string(), text: z.string() });

/** A question as the app renders it. Client-safe: no key, rubric or explanation (BE-TUT-05). */
export const AssessmentQuestion = z.object({
  questionId: Id,
  position: z.number().int().min(0),
  objectiveId: Id,
  type: QuestionType,
  /** Markdown + KaTeX `$…$`. `fill_blanks` marks blanks with `___`. */
  stem: z.string(),
  /** Choice options; `true_false_justify` has ids `true` / `false`. */
  options: z.array(ChoiceOption).optional(),
  /** Number of blanks for `fill_blanks`. */
  blanks: z.number().int().optional(),
  /** Items to order (`ordering`) or left column (`matching`). */
  items: z.array(ChoiceOption).optional(),
  /** Right column for `matching`. */
  matchTargets: z.array(ChoiceOption).optional(),
  difficulty: z.number().int().min(1).max(3),
  allowPhoto: z.boolean(),
  allowDictation: z.boolean(),
});
export type AssessmentQuestion = z.infer<typeof AssessmentQuestion>;

const ShortText = z.string().trim().min(1).max(4000);

/**
 * A student's answer (mirrors the tutor turn inputs of §6.1). `choice` answers single/multiple
 * choice and `true_false_justify` (`optionIds: ['true'|'false']` + `justification`).
 */
export const AnswerInput = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('choice'),
      optionIds: z.array(z.string().min(1).max(20)).min(1).max(10),
      justification: z.string().trim().max(4000).optional(),
    })
    .strict(),
  z
    .object({ kind: z.literal('fill'), blanks: z.array(z.string().max(200)).min(1).max(10) })
    .strict(),
  z
    .object({
      kind: z.literal('order'),
      itemIds: z.array(z.string().min(1).max(20)).min(1).max(10),
    })
    .strict(),
  z
    .object({
      kind: z.literal('match'),
      pairs: z
        .array(z.tuple([z.string().min(1).max(20), z.string().min(1).max(20)]))
        .min(1)
        .max(10),
    })
    .strict(),
  z
    .object({ kind: z.literal('steps'), steps: z.array(z.string().trim().max(500)).min(1).max(30) })
    .strict(),
  z
    .object({
      kind: z.literal('text'),
      text: ShortText,
      via: z.enum(['keyboard', 'dictation']).optional(),
    })
    .strict(),
  /** Handwritten work: an upload id from `POST /v1/uploads`. */
  z.object({ kind: z.literal('photo'), uploadId: Id }).strict(),
]);
export type AnswerInput = z.infer<typeof AnswerInput>;

/** `PUT /v1/assessments/:id/answers/:questionId` body. */
export const AnswerRequest = z.object({ input: AnswerInput }).strict();
export type AnswerRequest = z.infer<typeof AnswerRequest>;

/** Result of one graded answer (BE-GRD-03 output, client view). */
export const ItemResult = z.object({
  correct: z.boolean(),
  /** 0..1 */
  score: z.number().min(0).max(1),
  /** Spanish, age-appropriate; null when the grader had nothing to add. */
  feedback: z.string().nullable(),
  /** Per-step review for procedures and photo answers. */
  steps: z.array(z.object({ ok: z.boolean(), comment: z.string() })),
});
export type ItemResult = z.infer<typeof ItemResult>;

/** `PUT …/answers/:questionId` response: practice → feedback, mock exam → ack (BE-GRD-05). */
export const AnswerResponse = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('practice'), questionId: Id, result: ItemResult }),
  z.object({ mode: z.literal('mock_exam'), questionId: Id, accepted: z.literal(true) }),
]);
export type AnswerResponse = z.infer<typeof AnswerResponse>;

export const AssessmentItem = z.object({
  question: AssessmentQuestion,
  answered: z.boolean(),
  /** The student's own answer, as sent. */
  response: AnswerInput.nullable(),
  /** Null until graded; for mock exams null until submit. */
  result: ItemResult.nullable(),
});
export type AssessmentItem = z.infer<typeof AssessmentItem>;

/** Result per pillar at submit (BE-GRD-05), with the mastery it led to (BE-ENG-02). */
export const PillarResult = z.object({
  objectiveId: Id,
  title: z.string(),
  items: z.number().int(),
  answered: z.number().int(),
  /** 0..1, unanswered items count as 0. */
  result: z.number().min(0).max(1),
  masteryStatus: MasteryStatus,
  masteryScore: z.number().min(0).max(100),
});
export type PillarResult = z.infer<typeof PillarResult>;

export const Assessment = z.object({
  id: Id,
  studentId: Id,
  topicId: Id,
  eventId: Id.nullable(),
  mode: AssessmentMode,
  status: AssessmentStatus,
  /** "sin preparación completa": not every pillar was understood when it started. */
  unprepared: z.boolean(),
  timeLimitSeconds: z.number().int().nullable(),
  startedAt: IsoDateTime,
  /** `startedAt + timeLimitSeconds`; answers after it are rejected. */
  deadlineAt: IsoDateTime.nullable(),
  submittedAt: IsoDateTime.nullable(),
  /** 0-100, null until submitted. */
  score: z.number().min(0).max(100).nullable(),
  items: z.array(AssessmentItem),
  /** Null until submitted. */
  pillars: z.array(PillarResult).nullable(),
});
export type Assessment = z.infer<typeof Assessment>;
