// Assessment question generation (specs/backend.md §7, BE-GRD-05). One structured call writes
// the questions for every slot of an assessment; the server splits each one into a client-safe
// body (`questions.body`) and a server-only key (`question_keys`) with `splitQuestion`.
import { z } from 'zod';
import type { AiClient } from '../claude/client.ts';
import type { BudgetPolicy } from '../features.ts';
import { promptSafeInterestOther } from '../interests.ts';
import { loadPrompt, type SchoolLevel } from '../prompts.ts';
import type { AskQuestionInput } from '../tools/tutor-tools.ts';
import { AnswerKey, QuestionType } from '../tools/tutor-tools.ts';

const Option = z.object({ id: z.string().min(1), text: z.string().min(1) });

/** One generated question (model output). */
export const GeneratedQuestion = z.object({
  slot: z.number().int().min(0),
  objectiveId: z.string(),
  type: QuestionType,
  stem: z.string().min(1),
  options: z.array(Option).optional(),
  blanks: z.number().int().min(1).max(10).optional(),
  items: z.array(Option).optional(),
  matchTargets: z.array(Option).optional(),
  answer_key: AnswerKey,
  rubric: z.string().optional(),
  explanation: z.string().optional(),
  difficulty: z.number().int().min(1).max(3),
  allowPhoto: z.boolean().optional(),
});
export type GeneratedQuestion = z.infer<typeof GeneratedQuestion>;

export const GeneratedQuestions = z.object({ questions: z.array(GeneratedQuestion) });

export interface QuestionSlotRequest {
  slot: number;
  objectiveId: string;
  type: QuestionType;
  difficulty: 1 | 2 | 3;
  /** Stem of a question answered wrongly: write a similar one (BE-GRD-05). */
  similarTo?: string;
}

export interface QuestionGenerationInput {
  familyId: string;
  studentId: string | null;
  budget?: BudgetPolicy;
  signal?: AbortSignal;
  level: SchoolLevel;
  grade: number;
  subject: { code: string; name: string };
  topic: { title: string };
  objectives: Array<{ id: string; title: string; description?: string | null }>;
  slots: readonly QuestionSlotRequest[];
  /**
   * Interest labels for example themes (`interestLabels()` from the student's ids, M01-R05),
   * never raw ids. Omitted or empty: no interests are sent.
   */
  interests?: readonly string[];
  /** Guardian-typed extra interest: example wording only, cleaned before it is sent. */
  interestOther?: string | null;
}

/** A validated question ready to store: `AskQuestionInput` plus where it goes. */
export interface ValidQuestion {
  slot: number;
  objectiveId: string;
  question: AskQuestionInput;
  explanation: string | null;
}

const TRUE_FALSE_OPTIONS = [
  { id: 'true', text: 'Verdadero' },
  { id: 'false', text: 'Falso' },
];

const unique = (ids: readonly string[]): boolean => new Set(ids).size === ids.length;
const within = (ids: readonly string[], allowed: readonly { id: string }[] | undefined): boolean =>
  ids.every((id) => (allowed ?? []).some((o) => o.id === id));

/**
 * Structural problems that make a question ungradable (key missing, ids that do not exist...).
 * Empty list = the question can be stored and graded.
 */
export function questionKeyProblems(q: AskQuestionInput): string[] {
  const k = q.answer_key;
  const problems: string[] = [];
  const optionIds = (q.options ?? []).map((o) => o.id);
  if (!unique(optionIds)) problems.push('duplicate_option_ids');
  switch (q.type) {
    case 'single_choice':
      if (optionIds.length < 2) problems.push('options');
      if (k.correctOptionIds?.length !== 1 || !within(k.correctOptionIds, q.options))
        problems.push('key');
      break;
    case 'multiple_choice':
      if (optionIds.length < 2) problems.push('options');
      if (!k.correctOptionIds?.length || !within(k.correctOptionIds, q.options)) {
        problems.push('key');
      }
      break;
    case 'true_false_justify':
      if (k.trueFalse === undefined) problems.push('key');
      break;
    case 'fill_blanks':
      if (q.blanks === undefined || k.blanks?.length !== q.blanks) problems.push('key');
      break;
    case 'ordering': {
      const items = (q.items ?? []).map((i) => i.id);
      const order = k.order ?? [];
      if (items.length < 2 || !unique(items)) problems.push('items');
      if (order.length !== items.length || !unique(order) || !within(order, q.items))
        problems.push('key');
      break;
    }
    case 'matching': {
      const pairs = k.pairs ?? [];
      const left = (q.items ?? []).map((i) => i.id);
      if (left.length < 2 || !q.matchTargets?.length) problems.push('items');
      if (
        pairs.length !== left.length ||
        !within(
          pairs.map((p) => p.left),
          q.items,
        ) ||
        !within(
          pairs.map((p) => p.right),
          q.matchTargets,
        ) ||
        !unique(pairs.map((p) => p.left))
      )
        problems.push('key');
      break;
    }
    case 'short_answer':
      if (!k.value && !k.modelAnswer) problems.push('key');
      break;
    case 'math_procedure':
      if (!k.value) problems.push('key');
      break;
    case 'open_answer':
    case 'photo_answer':
      if (!k.modelAnswer && !q.rubric) problems.push('key');
      break;
  }
  return problems;
}

/** Normalizes a generated question: fixed true/false options, photo allowed for procedures. */
function normalize(g: GeneratedQuestion): AskQuestionInput {
  const q: AskQuestionInput = {
    type: g.type,
    stem: g.stem,
    answer_key: g.answer_key,
    difficulty: g.difficulty,
  };
  if (g.type === 'true_false_justify') q.options = TRUE_FALSE_OPTIONS;
  else if (g.options) q.options = g.options;
  if (g.blanks !== undefined) q.blanks = g.blanks;
  if (g.items) q.items = g.items;
  if (g.matchTargets) q.matchTargets = g.matchTargets;
  if (g.rubric) q.rubric = g.rubric;
  const allowPhoto =
    g.type === 'photo_answer' || g.type === 'math_procedure' || g.allowPhoto === true;
  if (allowPhoto) q.allowPhoto = true;
  return q;
}

/**
 * BE-GRD-05: generates one question per slot. Questions that do not match their slot (type,
 * objective, difficulty) or whose key is unusable are dropped; the caller decides whether the
 * remaining set is enough. Uses the GRADER model (feature `grade`).
 */
export async function generateAssessmentQuestions(
  ai: AiClient,
  input: QuestionGenerationInput,
): Promise<ValidQuestion[]> {
  if (input.slots.length === 0) return [];
  const interestOther = promptSafeInterestOther(input.interestOther);
  const request = JSON.stringify({
    level: input.level,
    grade: input.grade,
    subject: input.subject,
    topic: input.topic.title,
    objectives: input.objectives.map((o) => ({
      id: o.id,
      title: o.title,
      ...(o.description ? { description: o.description } : {}),
    })),
    slots: input.slots,
    ...(input.interests && input.interests.length > 0 ? { studentInterests: input.interests } : {}),
    ...(interestOther === null ? {} : { studentOtherInterest: interestOther }),
  });
  const { data } = await ai.callStructured(
    {
      feature: 'grade',
      familyId: input.familyId,
      studentId: input.studentId,
      ...(input.budget === undefined ? {} : { budget: input.budget }),
      ...(input.signal === undefined ? {} : { signal: input.signal }),
      system: { stable: loadPrompt('assessment-questions.system') },
      messages: [{ role: 'user', content: `<request>\n${request}\n</request>` }],
      maxTokens: 16_000,
      timeoutMs: 90_000,
      cacheConversation: false,
    },
    GeneratedQuestions,
  );
  const bySlot = new Map(input.slots.map((s) => [s.slot, s]));
  const out: ValidQuestion[] = [];
  for (const g of data.questions) {
    const slot = bySlot.get(g.slot);
    if (!slot || slot.objectiveId !== g.objectiveId || slot.type !== g.type) continue;
    const question = normalize({ ...g, difficulty: slot.difficulty });
    if (questionKeyProblems(question).length > 0) continue;
    bySlot.delete(g.slot);
    out.push({
      slot: g.slot,
      objectiveId: g.objectiveId,
      question,
      explanation: g.explanation ?? null,
    });
  }
  return out.sort((a, b) => a.slot - b.slot);
}
