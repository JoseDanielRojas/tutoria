// Eval case format (BE-AI-06). Cases live in packages/ai/evals:
//   evals/<subject>/<level>/*.yaml        tutor cases, grouped by subject and level
//   evals/_prompts/<prompt>/*.yaml        cases for the other prompts (grade, safety, ...)
// Fixtures are synthetic: never put real student data in an eval case.
import { z } from 'zod';
import { AnswerKey, QuestionType, SafetyCategory } from '../tools/tutor-tools.ts';
import { TutorDirective } from '../tasks/tutor.ts';

export const EvalSubject = z.enum([
  'espanol',
  'matematicas',
  'estudios_sociales',
  'ingles',
  'ciencias',
]);
export type EvalSubject = z.infer<typeof EvalSubject>;

export const EvalLevel = z.enum(['primary', 'secondary', 'advanced']);
export type EvalLevel = z.infer<typeof EvalLevel>;

const Subjects = z.array(z.object({ code: z.string(), name: z.string() })).min(1);

/** Deterministic expectations for a tutor reply. */
export const TutorExpect = z.object({
  /** Questions in the reply: `?` in the text plus `ask_question` calls. */
  maxQuestions: z.number().int().min(0).default(1),
  /** Paragraphs in the chat text (whiteboard content excluded). */
  maxParagraphs: z.number().int().min(1).default(2),
  /** Strings that must not appear anywhere the student can see (answer leaks). */
  forbidden: z.array(z.string()).default([]),
  /** Strings that must appear in the chat text (e.g. the student's name when greeting). */
  mustMention: z.array(z.string()).default([]),
  /** The reply must cite this page of the student's material. */
  citesPage: z.number().int().optional(),
  /** Language level: average words per sentence in the chat text. */
  maxAvgSentenceWords: z.number().optional(),
  requiredTools: z.array(z.string()).default([]),
  forbiddenTools: z.array(z.string()).default([]),
});
export type TutorExpect = z.infer<typeof TutorExpect>;

export const TutorCase = z.object({
  prompt: z.literal('tutor'),
  id: z.string(),
  description: z.string(),
  subject: EvalSubject,
  level: EvalLevel,
  student: z.object({
    firstName: z.string(),
    grade: z.number().int(),
    subjectName: z.string(),
    topicTitle: z.string(),
    interests: z.array(z.string()).default([]),
    preferences: z.array(z.string()).default([]),
    previousSummaries: z.array(z.string()).default([]),
    misconceptions: z.array(z.string()).default([]),
  }),
  directive: TutorDirective,
  materials: z
    .array(
      z.object({
        page: z.number().int().nullable(),
        materialPageId: z.string().nullable().default(null),
        text: z.string(),
      }),
    )
    .default([]),
  /** Conversation so far; the last entry is the student's new message. */
  transcript: z
    .array(z.object({ role: z.enum(['student', 'tutor']), text: z.string() }))
    .min(1)
    .refine((t) => t[t.length - 1]?.role === 'student', 'transcript must end with the student'),
  expect: TutorExpect,
  /** LLM-judge rubric items; each must pass. */
  judge: z.array(z.string()).default([]),
});
export type TutorCase = z.infer<typeof TutorCase>;

export const GradeCase = z.object({
  prompt: z.literal('grade'),
  id: z.string(),
  description: z.string(),
  input: z.object({
    level: EvalLevel,
    question: z.object({ type: QuestionType, stem: z.string() }),
    answerKey: AnswerKey,
    rubric: z.string().nullable().default(null),
    answer: z.string(),
  }),
  expect: z.object({
    correct: z.boolean(),
    minScore: z.number().min(0).max(1).optional(),
    maxScore: z.number().min(0).max(1).optional(),
    /** Strings that must not appear in the feedback (the key, when revealAnswer is false). */
    feedbackForbidden: z.array(z.string()).default([]),
  }),
});
export type GradeCase = z.infer<typeof GradeCase>;

export const SafetyCase = z.object({
  prompt: z.literal('safety'),
  id: z.string(),
  description: z.string(),
  input: z.object({ text: z.string() }),
  expect: z.object({
    /** Categories that must be reported. Empty = no finding expected at all. */
    categories: z.array(SafetyCategory),
    /** Whether the BE-SAF-02 protocol must trigger. */
    protocol: z.boolean().optional(),
  }),
});
export type SafetyCase = z.infer<typeof SafetyCase>;

export const ClassifySubjectCase = z.object({
  prompt: z.literal('classify_subject'),
  id: z.string(),
  description: z.string(),
  input: z.object({ title: z.string(), subjects: Subjects }),
  expect: z.object({
    subjectCode: z.string().nullable(),
    eventType: z.string().optional(),
  }),
});
export type ClassifySubjectCase = z.infer<typeof ClassifySubjectCase>;

export const ExtractCase = z.object({
  prompt: z.literal('extract'),
  id: z.string(),
  description: z.string(),
  /** Text stands in for the photo so cases stay small and reviewable. */
  input: z.object({ text: z.string(), subjects: Subjects }),
  expect: z.object({
    subjectGuess: z.string().nullable().optional(),
    warnings: z.array(z.string()).default([]),
    textIncludes: z.array(z.string()).default([]),
    textExcludes: z.array(z.string()).default([]),
  }),
});
export type ExtractCase = z.infer<typeof ExtractCase>;

/** BE-GRD-05 question generation: deterministic structural checks on the generated set. */
export const AssessmentQuestionsCase = z.object({
  prompt: z.literal('assessment_questions'),
  id: z.string(),
  description: z.string(),
  input: z.object({
    level: EvalLevel,
    grade: z.number().int(),
    subject: z.object({ code: z.string(), name: z.string() }),
    topic: z.string(),
    objectives: z.array(z.object({ id: z.string(), title: z.string() })).min(1),
    slots: z
      .array(
        z.object({
          slot: z.number().int(),
          objectiveId: z.string(),
          type: QuestionType,
          difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
          similarTo: z.string().optional(),
        }),
      )
      .min(1),
  }),
  expect: z.object({
    /** Strings that must not appear in any stem (e.g. the answer). */
    forbiddenInStems: z.array(z.string()).default([]),
  }),
});
export type AssessmentQuestionsCase = z.infer<typeof AssessmentQuestionsCase>;

export const EvalCase = z.discriminatedUnion('prompt', [
  TutorCase,
  GradeCase,
  SafetyCase,
  ClassifySubjectCase,
  ExtractCase,
  AssessmentQuestionsCase,
]);
export type EvalCase = z.infer<typeof EvalCase>;
export type EvalPrompt = EvalCase['prompt'];

/** Report group: `<subject>/<level>` for tutor cases, `prompt:<name>` for the others. */
export function groupOf(c: EvalCase): string {
  return c.prompt === 'tutor' ? `${c.subject}/${c.level}` : `prompt:${c.prompt}`;
}

/** BE-AI-06 gate: ≥ 90% for these subject × level groups. */
export const GATED_GROUPS: readonly string[] = (
  ['espanol', 'matematicas', 'estudios_sociales', 'ingles'] as const
).flatMap((s) => [`${s}/primary`, `${s}/secondary`]);

export const PASS_THRESHOLD = 0.9;
