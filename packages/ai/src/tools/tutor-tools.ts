// Tutor tools (specs/backend.md §6.5). The model produces content through these tools; the API
// executes them. Pillar transitions and review scheduling are NOT tools: packages/engine decides
// them (scope tools marcar_pilar / programar_repaso / revisar_respuesta are intentionally absent).
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import type { ClaudeContentBlock, ClaudeTool } from '../claude/transport.ts';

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

export const SafetyCategory = z.enum([
  'distress',
  'self_harm',
  'abuse',
  'bullying',
  'inappropriate_content',
  'personal_data',
  'off_topic',
]);
export type SafetyCategory = z.infer<typeof SafetyCategory>;

export const SafetySeverity = z.enum(['low', 'medium', 'high']);
export type SafetySeverity = z.infer<typeof SafetySeverity>;

const WhiteboardBlock = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('markdown'), text: z.string().min(1) }),
  z.object({ kind: z.literal('formula'), latex: z.string().min(1) }),
  z.object({
    kind: z.literal('image'),
    materialPageId: z.string().min(1),
    crop: z
      .object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() })
      .optional(),
  }),
  z.object({ kind: z.literal('steps'), steps: z.array(z.string().min(1)).min(1) }),
  z.object({ kind: z.literal('diagram'), mermaid: z.string().min(1) }),
]);

export const ShowWhiteboardInput = z.object({
  blocks: z.array(WhiteboardBlock).min(1).max(8),
});
export type ShowWhiteboardInput = z.infer<typeof ShowWhiteboardInput>;

const Option = z.object({ id: z.string().min(1), text: z.string().min(1) });

/** Answer key. Server-only: stored in `question_keys`, never sent to the client (BE-TUT-05). */
export const AnswerKey = z.object({
  correctOptionIds: z.array(z.string()).optional(),
  trueFalse: z.boolean().optional(),
  blanks: z.array(z.string()).optional(),
  order: z.array(z.string()).optional(),
  pairs: z.array(z.object({ left: z.string(), right: z.string() })).optional(),
  /** Expected value for short answers and math (checked with mathjs by the grader). */
  value: z.string().optional(),
  /** Model answer for open answers and procedures. */
  modelAnswer: z.string().optional(),
});
export type AnswerKey = z.infer<typeof AnswerKey>;

export const AskQuestionInput = z.object({
  type: QuestionType,
  stem: z.string().min(1),
  options: z.array(Option).optional(),
  /** Number of blanks for `fill_blanks` (marked `___` in the stem). */
  blanks: z.number().int().min(1).max(10).optional(),
  items: z.array(Option).optional(),
  /** Right-hand column for `matching`. */
  matchTargets: z.array(Option).optional(),
  answer_key: AnswerKey,
  rubric: z.string().optional(),
  difficulty: z.number().int().min(1).max(3),
  allowPhoto: z.boolean().optional(),
});
export type AskQuestionInput = z.infer<typeof AskQuestionInput>;

export const NotifyGuardianInput = z.object({
  reason: z.enum(['learning_difficulty', 'achievement', 'wellbeing', 'other']),
  /** Short, factual note for the guardian, in Spanish. */
  message: z.string().min(1).max(500),
});
export type NotifyGuardianInput = z.infer<typeof NotifyGuardianInput>;

export const FlagSafetyInput = z.object({
  category: SafetyCategory,
  severity: SafetySeverity,
  /** Minimal excerpt of the student's message that triggered the flag. */
  excerpt: z.string().min(1).max(300),
});
export type FlagSafetyInput = z.infer<typeof FlagSafetyInput>;

export const TUTOR_TOOL_SCHEMAS = {
  show_whiteboard: ShowWhiteboardInput,
  ask_question: AskQuestionInput,
  notify_guardian: NotifyGuardianInput,
  flag_safety: FlagSafetyInput,
} as const;

export type TutorToolName = keyof typeof TUTOR_TOOL_SCHEMAS;

export type TutorToolCall = {
  [K in TutorToolName]: { id: string; name: K; input: z.infer<(typeof TUTOR_TOOL_SCHEMAS)[K]> };
}[TutorToolName];

const DESCRIPTIONS: Record<TutorToolName, string> = {
  show_whiteboard:
    'Show visual content on the student whiteboard: markdown, a LaTeX formula, a crop of a page of the student material, numbered steps or a mermaid diagram. Use it for worked examples and anything that needs layout; keep the chat text short.',
  ask_question:
    'Ask the student exactly one question as an interactive component. Include the answer_key and, for open answers, a rubric: the server stores them and never shows them to the student. Call it after your text, as the last tool of the message.',
  notify_guardian:
    'Send a short, factual note to the guardian. Only for something the guardian should know now; never for routine progress. Rate limited by the server.',
  flag_safety:
    'Report a safety concern in the student message (distress, self harm, abuse, bullying, inappropriate content, personal data, off topic). The server applies the safety protocol.',
};

function toolDef(name: TutorToolName): ClaudeTool {
  // The SDK helper converts Zod to JSON Schema and strips constraints the API does not accept;
  // they are still enforced by `parseTutorToolCall` with the original Zod schema.
  const { schema } = betaZodOutputFormat(TUTOR_TOOL_SCHEMAS[name]);
  return {
    name,
    description: DESCRIPTIONS[name],
    strict: true,
    input_schema: { ...schema, type: 'object' },
  };
}

/** Tool definitions in a fixed order (stable prefix for prompt caching). */
export const TUTOR_TOOLS: readonly ClaudeTool[] = (
  ['show_whiteboard', 'ask_question', 'notify_guardian', 'flag_safety'] as const
).map(toolDef);

export type ToolParseResult =
  | { ok: true; call: TutorToolCall }
  | { ok: false; id: string; name: string; reason: 'unknown_tool' | 'invalid_input' };

/** Validates one `tool_use` block against its Zod schema [BE-AI-03]. */
export function parseTutorToolCall(block: {
  id: string;
  name: string;
  input: unknown;
}): ToolParseResult {
  if (!(block.name in TUTOR_TOOL_SCHEMAS)) {
    return { ok: false, id: block.id, name: block.name, reason: 'unknown_tool' };
  }
  const name = block.name as TutorToolName;
  const parsed = TUTOR_TOOL_SCHEMAS[name].safeParse(block.input);
  if (!parsed.success) return { ok: false, id: block.id, name, reason: 'invalid_input' };
  return { ok: true, call: { id: block.id, name, input: parsed.data } as TutorToolCall };
}

/** Extracts and validates all tool calls from a response, in order. */
export function parseTutorToolCalls(content: readonly ClaudeContentBlock[]): ToolParseResult[] {
  return content.flatMap((b) => (b.type === 'tool_use' ? [parseTutorToolCall(b)] : []));
}

/** Client-safe question body (`questions.body`, DB-12). Contains no answer fields. */
export interface PublicQuestionBody {
  type: QuestionType;
  stem: string;
  options?: Array<{ id: string; text: string }>;
  blanks?: number;
  items?: Array<{ id: string; text: string }>;
  matchTargets?: Array<{ id: string; text: string }>;
  difficulty: number;
  allowPhoto: boolean;
}

/**
 * Splits an `ask_question` call into the client-safe body and the server-only key
 * (`question_keys`). The answer never leaves the server before the student answers.
 */
export function splitQuestion(input: AskQuestionInput): {
  body: PublicQuestionBody;
  key: { answerKey: AnswerKey; rubric: string | null };
} {
  const body: PublicQuestionBody = {
    type: input.type,
    stem: input.stem,
    difficulty: input.difficulty,
    allowPhoto: input.allowPhoto ?? input.type === 'math_procedure',
  };
  if (input.options) body.options = input.options.map((o) => ({ id: o.id, text: o.text }));
  if (input.blanks !== undefined) body.blanks = input.blanks;
  if (input.items) body.items = input.items.map((o) => ({ id: o.id, text: o.text }));
  if (input.matchTargets) {
    body.matchTargets = input.matchTargets.map((o) => ({ id: o.id, text: o.text }));
  }
  return { body, key: { answerKey: input.answer_key, rubric: input.rubric ?? null } };
}
