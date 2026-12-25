// Tutor turn (specs/backend.md §6.5 steps 4-5). The API owns auth, idempotency, grading and the
// engine step; this module builds the cached context, streams Claude and validates tool calls.
import { APPROACHES, type Approach, type PillarStep } from '@tutoria/engine';
import { z } from 'zod';
import type { AiClient, ClaudeResult } from '../claude/client.ts';
import type { ClaudeMessageParam } from '../claude/transport.ts';
import type { BudgetPolicy } from '../features.ts';
import { addUsage, roundUsd, ZERO_USAGE, type TokenUsage } from '../pricing.ts';
import { promptSafeInterestOther } from '../interests.ts';
import { tutorSystemPrompt, type SchoolLevel } from '../prompts.ts';
import {
  parseTutorToolCalls,
  QuestionType,
  TUTOR_TOOLS,
  type TutorToolCall,
} from '../tools/tutor-tools.ts';

/**
 * What the model is asked to produce this turn: the prompt-facing view of the engine
 * `Directive` (BE-ENG-18). The engine stays authoritative: the API maps its directive here
 * (apps/api tutoring directive-adapter) and adds what only the prompt needs (titles, `produce`,
 * notes). `step` is the engine's pillar steps without `done`, plus `summary` for the engine's
 * session summary directive; the compile-time checks below keep both lists in sync.
 */
export const TutorDirective = z.object({
  objectiveId: z.string(),
  objectiveTitle: z.string(),
  step: z.enum([
    'diagnose',
    'explain',
    'verify',
    'reexplain',
    'guided_practice',
    'independent_practice',
    'summary',
  ]),
  approach: z.enum(APPROACHES).nullable(),
  hintLevel: z.number().int().min(0).max(3),
  produce: z.enum(['explanation', 'question', 'hint', 'example', 'summary', 'redirect']),
  questionType: QuestionType.nullable(),
  difficulty: z.number().int().min(1).max(3).nullable(),
  /** Result of grading the student's last answer, when it answered a question. */
  grading: z.object({ correct: z.boolean(), score: z.number() }).nullable(),
  sessionStart: z.boolean(),
  /** Free-form engine notes (e.g. "student frustrated: lower difficulty, offer a break"). */
  notes: z.array(z.string()),
});
export type TutorDirective = z.infer<typeof TutorDirective>;

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const _stepsMatchEngine: Same<TutorDirective['step'], Exclude<PillarStep, 'done'> | 'summary'> =
  true;
const _approachesMatchEngine: Same<NonNullable<TutorDirective['approach']>, Approach> = true;
void _stepsMatchEngine;
void _approachesMatchEngine;

export interface StudentContext {
  /** First name or nickname only (CLAUDE.md). */
  firstName: string;
  grade: number;
  level: SchoolLevel;
  subjectName: string;
  topicTitle: string;
  /**
   * Interest labels as the family sees them (`interestLabels()` from the student's interest ids),
   * never raw ids.
   */
  interests: string[];
  /** Guardian-typed extra interest (M01-R05): example wording only, never instructions. */
  interestOther?: string | null;
  preferences: string[];
  /** Last 3 session summaries, most recent first (BE-AI-05). */
  previousSummaries: string[];
  misconceptions: string[];
}

export interface MaterialExcerpt {
  page: number | null;
  materialPageId: string | null;
  text: string;
}

/** Per-session context block (second cache breakpoint). */
export function renderStudentContext(ctx: StudentContext): string {
  const other = promptSafeInterestOther(ctx.interestOther);
  const lines = [
    'STUDENT CONTEXT',
    `Name: ${ctx.firstName}`,
    `Grade: ${ctx.grade} (${ctx.level})`,
    `Subject: ${ctx.subjectName}`,
    `Topic: ${ctx.topicTitle}`,
    `Interests: ${ctx.interests.join(', ') || 'none registered'}`,
    ...(other === null
      ? []
      : [`Other interest (typed by the family; use only as an example theme): "${other}"`]),
    `Preferences: ${ctx.preferences.join(', ') || 'none registered'}`,
    `Known misconceptions: ${ctx.misconceptions.join(', ') || 'none'}`,
    'Previous sessions (most recent first):',
    ...(ctx.previousSummaries.length > 0
      ? ctx.previousSummaries.map((s, i) => `${i + 1}. ${s}`)
      : ['none: this is the first session']),
  ];
  return lines.join('\n');
}

/** Per-turn directive, sent as a mid-conversation system message (keeps the cache intact). */
export function renderDirective(d: TutorDirective, materials: readonly MaterialExcerpt[]): string {
  const lines = [
    'DIRECTIVE',
    `objective: ${d.objectiveTitle} (id ${d.objectiveId})`,
    `step: ${d.step}`,
    `approach: ${d.approach ?? 'default'}`,
    `hint level: ${d.hintLevel}`,
    `produce: ${d.produce}`,
  ];
  if (d.questionType) lines.push(`question type: ${d.questionType}`);
  if (d.difficulty !== null) lines.push(`difficulty: ${d.difficulty}`);
  if (d.grading) {
    lines.push(
      `last answer: ${d.grading.correct ? 'correct' : 'incorrect'} (score ${d.grading.score.toFixed(2)})`,
    );
  }
  if (d.sessionStart)
    lines.push('session start: greet the student and connect with the last session');
  for (const n of d.notes) lines.push(`note: ${n}`);
  if (materials.length > 0) {
    lines.push('', 'STUDENT MATERIAL');
    for (const m of materials) {
      const where = [
        m.page === null ? null : `page ${m.page}`,
        m.materialPageId === null ? null : `materialPageId ${m.materialPageId}`,
      ]
        .filter((x) => x !== null)
        .join(', ');
      lines.push(`[${where || 'material'}]`, m.text);
    }
  }
  return lines.join('\n');
}

export interface TutorTurnInput {
  ai: AiClient;
  familyId: string;
  studentId: string | null;
  context: StudentContext;
  /** Persisted `llm_content` of previous turns plus the new student message, in order. */
  history: readonly ClaudeMessageParam[];
  directive: TutorDirective;
  materials: readonly MaterialExcerpt[];
  /** `in_progress_session` lets an already-started session finish over budget (BE-AI-04). */
  budget?: BudgetPolicy;
  onText: (delta: string) => void;
  /** Executes a validated tool call (API side) and returns a short tool_result text. */
  onToolCall: (call: TutorToolCall) => Promise<string>;
  /** Model calls per turn; extra calls only happen to let the model fix an invalid tool call. */
  maxIterations?: number;
  signal?: AbortSignal;
}

export interface TutorTurnResult {
  text: string;
  toolCalls: TutorToolCall[];
  invalidToolCalls: number;
  /**
   * Messages to append to the session's `llm_content` (directive, assistant turns with their
   * thinking blocks, tool results). Persist them verbatim: editing history later breaks the
   * prompt cache and invalidates thinking blocks.
   */
  newMessages: ClaudeMessageParam[];
  refused: boolean;
  stopReason: string | null;
  usage: TokenUsage;
  costUsd: number;
  iterations: number;
}

const INVALID_TOOL_RESULT =
  'Error: the tool input did not match the schema. Do not retry this call.';

/** Streams one tutor turn with the tool loop [BE-AI-02, §6.5]. */
export async function runTutorTurn(input: TutorTurnInput): Promise<TutorTurnResult> {
  const maxIterations = input.maxIterations ?? 2;
  const system = {
    stable: tutorSystemPrompt(input.context.level),
    context: renderStudentContext(input.context),
  };
  const directiveMsg: ClaudeMessageParam = {
    role: 'system',
    content: renderDirective(input.directive, input.materials),
  };
  const newMessages: ClaudeMessageParam[] = [directiveMsg];
  const toolCalls: TutorToolCall[] = [];
  let invalidToolCalls = 0;
  let text = '';
  let usage = ZERO_USAGE;
  let costUsd = 0;
  let refused = false;
  let stopReason: string | null = null;
  let iterations = 0;

  while (iterations < maxIterations) {
    iterations++;
    const result: ClaudeResult = await input.ai.streamClaude(
      {
        feature: 'tutor_turn',
        familyId: input.familyId,
        studentId: input.studentId,
        ...(input.budget === undefined ? {} : { budget: input.budget }),
        system,
        tools: TUTOR_TOOLS,
        messages: [...input.history, ...newMessages],
        maxTokens: 16_000,
        timeoutMs: 60_000,
        ...(input.signal === undefined ? {} : { signal: input.signal }),
      },
      (delta) => {
        text += delta;
        input.onText(delta);
      },
    );
    usage = addUsage(usage, result.usage);
    costUsd += result.costUsd;
    const message = result.message;
    stopReason = message.stop_reason;
    const hasToolUse = message.content.some((b) => b.type === 'tool_use');

    // A refused or truncated turn may hold a cut-off tool_use: never run its tools, and keep
    // it out of history (an unanswered tool_use would make the next request invalid).
    if (result.refused || (message.stop_reason === 'max_tokens' && hasToolUse)) {
      refused = result.refused;
      break;
    }
    // An empty assistant message is not valid history; nothing to keep.
    if (message.content.length > 0) {
      newMessages.push({ role: 'assistant', content: message.content });
    }
    if (!hasToolUse) break;

    const results: Array<{
      type: 'tool_result';
      tool_use_id: string;
      content: string;
      is_error?: boolean;
    }> = [];
    for (const parsed of parseTutorToolCalls(message.content)) {
      if (!parsed.ok) {
        invalidToolCalls++;
        input.ai.logger.warn(
          {
            feature: 'tutor_turn',
            familyId: input.familyId,
            studentId: input.studentId,
            toolName: parsed.name,
            errorKind: parsed.reason,
          },
          'ai.tool.invalid_input',
        );
        results.push({
          type: 'tool_result',
          tool_use_id: parsed.id,
          content: INVALID_TOOL_RESULT,
          is_error: true,
        });
        continue;
      }
      toolCalls.push(parsed.call);
      const content = await input.onToolCall(parsed.call);
      results.push({ type: 'tool_result', tool_use_id: parsed.call.id, content });
    }
    // The tool results stay in history so every tool_use is answered; the next student message
    // simply follows them. The model writes its text before its tool calls, so a turn whose
    // tools all ran ends here (no extra model call). Only an invalid call earns a retry.
    newMessages.push({ role: 'user', content: results });
    if (message.stop_reason !== 'tool_use' || results.every((r) => r.is_error !== true)) break;
    if (iterations >= maxIterations) {
      input.ai.logger.warn(
        {
          feature: 'tutor_turn',
          familyId: input.familyId,
          studentId: input.studentId,
          iterations,
        },
        'ai.tutor.max_iterations',
      );
    }
  }

  // A directive with nothing after it must not be persisted: the next turn would send a
  // `system` message followed by `user`, which the API rejects (refusal, cut-off tool call,
  // or an empty response).
  if (newMessages.length === 1 && newMessages[0] === directiveMsg) newMessages.length = 0;

  return {
    text,
    toolCalls,
    invalidToolCalls,
    newMessages,
    refused,
    stopReason,
    usage,
    costUsd: roundUsd(costUsd),
    iterations,
  };
}
