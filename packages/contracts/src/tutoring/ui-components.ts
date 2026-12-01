// UI components sent by the tutor (specs/backend.md §6.3, `UiComponent`). Rendered by the app,
// never parsed from text. Contract change: reviewed by both developers (CLAUDE.md).
//
// BE-TUT-05: nothing here may carry an answer key. `UiQuestion` is strict and has no answer
// fields; a contract test walks every schema reachable from `UiComponent` and `TutorEvent`.
import { z } from 'zod';
import { Id } from '../m1/common.ts';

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

/** DB `pillar_status` (session_pillars.status). */
export const PillarStatus = z.enum([
  'pending',
  'in_progress',
  'understood',
  'needs_reinforcement',
  'skipped',
]);
export type PillarStatus = z.infer<typeof PillarStatus>;

/** Step of a pillar in the engine (BE-ENG-10..14), `session_pillars.current_step`. */
export const PillarStep = z.enum([
  'diagnose',
  'explain',
  'verify',
  'reexplain',
  'guided_practice',
  'independent_practice',
  'done',
]);
export type PillarStep = z.infer<typeof PillarStep>;

const Crop = z
  .object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() })
  .strict();

/** One whiteboard block: `markdown | formula | image{materialPageId, crop?} | steps[] | diagram{mermaid}`. */
export const WhiteboardBlock = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('markdown'), text: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('formula'), latex: z.string().min(1) }).strict(),
  z
    .object({ kind: z.literal('image'), materialPageId: z.string().min(1), crop: Crop.optional() })
    .strict(),
  z.object({ kind: z.literal('steps'), steps: z.array(z.string().min(1)).min(1) }).strict(),
  z.object({ kind: z.literal('diagram'), mermaid: z.string().min(1) }).strict(),
]);
export type WhiteboardBlock = z.infer<typeof WhiteboardBlock>;

export const UiWhiteboard = z
  .object({ kind: z.literal('whiteboard'), blocks: z.array(WhiteboardBlock).min(1) })
  .strict();
export type UiWhiteboard = z.infer<typeof UiWhiteboard>;

export const QuestionOption = z.object({ id: z.string().min(1), text: z.string().min(1) }).strict();
export type QuestionOption = z.infer<typeof QuestionOption>;

/**
 * A question as the client sees it (BE-TUT-05): stem and choices only. For `true_false_justify`
 * the client answers with option ids `true` / `false` plus a justification.
 */
export const UiQuestion = z
  .object({
    kind: z.literal('question'),
    questionId: Id,
    type: QuestionType,
    stem: z.string().min(1),
    options: z.array(QuestionOption).optional(),
    /** Number of blanks for `fill_blanks` (marked `___` in the stem). */
    blanks: z.number().int().min(1).optional(),
    /** Items to order (`ordering`) or left column (`matching`). */
    items: z.array(QuestionOption).optional(),
    /** Right column for `matching`. */
    matchTargets: z.array(QuestionOption).optional(),
    difficulty: z.number().int().min(1).max(3),
    allowPhoto: z.boolean(),
    allowDictation: z.boolean(),
  })
  .strict();
export type UiQuestion = z.infer<typeof UiQuestion>;

export const UiPillarProgress = z
  .object({
    kind: z.literal('pillar_progress'),
    pillars: z.array(
      z.object({ objectiveId: Id, title: z.string(), status: PillarStatus }).strict(),
    ),
  })
  .strict();
export type UiPillarProgress = z.infer<typeof UiPillarProgress>;

export const UiSessionSummary = z
  .object({
    kind: z.literal('session_summary'),
    /** Up to three key ideas of the session. */
    ideas: z.array(z.string().min(1)).min(1).max(3),
    achievement: z.string().min(1).optional(),
    nextStep: z.string().min(1),
  })
  .strict();
export type UiSessionSummary = z.infer<typeof UiSessionSummary>;

export const SuggestBreakReason = z.enum(['frustration', 'time_limit']);
export type SuggestBreakReason = z.infer<typeof SuggestBreakReason>;

export const UiSuggestBreak = z
  .object({ kind: z.literal('suggest_break'), reason: SuggestBreakReason })
  .strict();
export type UiSuggestBreak = z.infer<typeof UiSuggestBreak>;

export const UiAssessmentReady = z
  .object({ kind: z.literal('assessment_ready'), topicId: Id, unprepared: z.boolean() })
  .strict();
export type UiAssessmentReady = z.infer<typeof UiAssessmentReady>;

/** §6.3 discriminated union, discriminator `kind`. */
export const UiComponent = z.discriminatedUnion('kind', [
  UiWhiteboard,
  UiQuestion,
  UiPillarProgress,
  UiSessionSummary,
  UiSuggestBreak,
  UiAssessmentReady,
]);
export type UiComponent = z.infer<typeof UiComponent>;
