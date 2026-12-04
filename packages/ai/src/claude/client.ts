import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { z } from 'zod';
import { AiError } from '../errors.ts';
import {
  DEFAULT_BUDGET_POLICY,
  FEATURE_ROLE,
  type AiFeature,
  type BudgetPolicy,
} from '../features.ts';
import { silentLogger, type AiLogger } from '../logger.ts';
import { FALLBACK_BETA, MODELS, type ModelRole } from '../models.ts';
import { claudeCostUsd, priceFor, roundUsd, type TokenUsage } from '../pricing.ts';
import {
  backoffDelayMs,
  classifyError,
  DEFAULT_RETRY_POLICY,
  realSleep,
  toAiError,
  type RetryPolicy,
  type Sleep,
} from '../retry.ts';
import { assertWithinBudget, recordUsage, type AiUsageRepository } from '../usage.ts';
import type {
  ClaudeMessage,
  ClaudeMessageParam,
  ClaudeRequest,
  ClaudeTool,
  ClaudeTransport,
} from './transport.ts';

export type ClaudeFeature = Exclude<AiFeature, 'embed'>;

/** One Claude call as packages/ai callers describe it [BE-AI-02]. */
export interface ClaudeCall {
  feature: ClaudeFeature;
  familyId: string | null;
  studentId: string | null;
  /** Defaults to `FEATURE_ROLE[feature]`. */
  role?: ModelRole;
  /** Defaults to `DEFAULT_BUDGET_POLICY[feature]`. */
  budget?: BudgetPolicy;
  /**
   * `stable`: prompt rules that are identical across requests (cached together with `tools`).
   * `context`: per-session context such as the student profile (second cache breakpoint).
   * Volatile per-turn data goes in `messages` (e.g. a mid-conversation system message).
   */
  system: { stable: string; context?: string };
  messages: readonly ClaudeMessageParam[];
  /** Deterministic order matters for caching: pass the same array every time. */
  tools?: readonly ClaudeTool[];
  /** JSON schema for `output_config.format` (structured output, BE-AI-03). */
  outputSchema?: Record<string, unknown>;
  maxTokens?: number;
  timeoutMs?: number;
  /** Put a cache breakpoint on the last user message so the history is reused next turn. */
  cacheConversation?: boolean;
  signal?: AbortSignal;
}

export interface ClaudeResult {
  message: ClaudeMessage;
  /** Model that served the response (differs from the requested one after a fallback). */
  model: string;
  usage: TokenUsage;
  costUsd: number;
  /** `stop_reason === 'refusal'` after any fallbacks: callers show a neutral redirect. */
  refused: boolean;
}

export interface AiClientDeps {
  transport: ClaudeTransport;
  usage: AiUsageRepository;
  logger?: AiLogger;
  now?: () => Date;
  sleep?: Sleep;
  random?: () => number;
  retry?: RetryPolicy;
}

const DEFAULT_MAX_TOKENS = 16_000;
const DEFAULT_TIMEOUT_MS = 60_000;

/** Builds the request: model routing, effort, caching breakpoints, refusal fallback. */
export function buildClaudeRequest(call: ClaudeCall): ClaudeRequest {
  const cfg = MODELS[call.role ?? FEATURE_ROLE[call.feature]];
  const ephemeral = { type: 'ephemeral' } as const;
  const system: Array<{ type: 'text'; text: string; cache_control?: typeof ephemeral }> = [
    { type: 'text', text: call.system.stable, cache_control: ephemeral },
  ];
  if (call.system.context !== undefined && call.system.context.length > 0) {
    system.push({ type: 'text', text: call.system.context, cache_control: ephemeral });
  }
  const messages =
    call.cacheConversation === false
      ? [...call.messages]
      : withConversationBreakpoint(call.messages);
  const request: ClaudeRequest = {
    model: cfg.id,
    max_tokens: call.maxTokens ?? DEFAULT_MAX_TOKENS,
    system,
    messages,
    output_config: {
      effort: cfg.effort,
      ...(call.outputSchema === undefined
        ? {}
        : { format: { type: 'json_schema', schema: call.outputSchema } }),
    },
  };
  if (call.tools !== undefined && call.tools.length > 0) {
    request.tools = [...call.tools];
    // Forced tool_choice is rejected on the current models; `auto` + strict schemas instead.
    request.tool_choice = { type: 'auto' };
  }
  if (cfg.refusalFallback) {
    request.betas = [FALLBACK_BETA];
    request.fallbacks = 'default';
  }
  return request;
}

/**
 * Returns a copy of `messages` with a cache breakpoint on the last block of the last user
 * message. Mid-conversation system messages after it stay outside the cached prefix.
 */
export function withConversationBreakpoint(
  messages: readonly ClaudeMessageParam[],
): ClaudeMessageParam[] {
  const out = [...messages];
  for (let i = out.length - 1; i >= 0; i--) {
    const m = out[i];
    if (m?.role !== 'user') continue;
    const blocks =
      typeof m.content === 'string' ? [{ type: 'text' as const, text: m.content }] : [...m.content];
    const last = blocks[blocks.length - 1];
    if (last === undefined) return out;
    if (
      last.type === 'text' ||
      last.type === 'tool_result' ||
      last.type === 'image' ||
      last.type === 'document'
    ) {
      blocks[blocks.length - 1] = { ...last, cache_control: { type: 'ephemeral' } };
      out[i] = { ...m, content: blocks };
    }
    return out;
  }
  return out;
}

export function usageFromMessage(message: ClaudeMessage): TokenUsage {
  const u = message.usage;
  const cacheCreation = u.cache_creation;
  return {
    inputTokens: u.input_tokens,
    outputTokens: u.output_tokens,
    cacheReadTokens: u.cache_read_input_tokens ?? 0,
    cacheWrite5mTokens:
      cacheCreation?.ephemeral_5m_input_tokens ?? u.cache_creation_input_tokens ?? 0,
    cacheWrite1hTokens: cacheCreation?.ephemeral_1h_input_tokens ?? 0,
  };
}

/**
 * Cost of a response. When a server-side fallback served part of the turn, each iteration is
 * priced at the model that ran it; otherwise the top-level usage at the serving model.
 */
export function costFromMessage(message: ClaudeMessage, requestedModel: string): number {
  const iterations = message.usage.iterations ?? [];
  if (!iterations.some((it) => it.type === 'fallback_message')) {
    return claudeCostUsd(message.model, usageFromMessage(message));
  }
  let total = 0;
  for (const it of iterations) {
    if (it.type !== 'message' && it.type !== 'fallback_message') continue;
    total += claudeCostUsd(it.model ?? requestedModel, {
      inputTokens: it.input_tokens,
      outputTokens: it.output_tokens,
      cacheReadTokens: it.cache_read_input_tokens,
      cacheWrite5mTokens:
        it.cache_creation?.ephemeral_5m_input_tokens ?? it.cache_creation_input_tokens,
      cacheWrite1hTokens: it.cache_creation?.ephemeral_1h_input_tokens ?? 0,
    });
  }
  return roundUsd(total);
}

export interface AiClient {
  /** Non-streaming call with budget check, retries and usage metering [BE-AI-02]. */
  callClaude(call: ClaudeCall): Promise<ClaudeResult>;
  /**
   * Streaming call. Text deltas go to `onText`. Retries only happen before the first delta was
   * emitted, so the client never receives duplicated text.
   */
  streamClaude(call: ClaudeCall, onText: (delta: string) => void): Promise<ClaudeResult>;
  /** Structured output (`output_config.format`) validated with Zod [BE-AI-03]. */
  callStructured<S extends z.ZodType>(
    call: Omit<ClaudeCall, 'outputSchema'>,
    schema: S,
  ): Promise<{ data: z.infer<S>; result: ClaudeResult }>;
  readonly usage: AiUsageRepository;
  readonly logger: AiLogger;
}

export function createAiClient(deps: AiClientDeps): AiClient {
  const logger = deps.logger ?? silentLogger;
  const now = deps.now ?? (() => new Date());
  const sleep = deps.sleep ?? realSleep;
  const policy = deps.retry ?? DEFAULT_RETRY_POLICY;
  const random = deps.random ?? Math.random;

  async function run(
    call: ClaudeCall,
    onText: ((delta: string) => void) | undefined,
  ): Promise<ClaudeResult> {
    const policyForCall = call.budget ?? DEFAULT_BUDGET_POLICY[call.feature];
    const ids = { feature: call.feature, familyId: call.familyId, studentId: call.studentId };
    await assertWithinBudget(deps.usage, logger, { ...ids, policy: policyForCall, at: now() });

    const request = buildClaudeRequest(call);
    const timeoutMs = call.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    let emitted = false;
    let message: ClaudeMessage | undefined;
    const started = Date.now();

    for (let attempt = 0; message === undefined; attempt++) {
      try {
        const options = {
          timeoutMs,
          ...(call.signal === undefined ? {} : { signal: call.signal }),
        };
        message =
          onText === undefined
            ? await deps.transport.create(request, options)
            : await deps.transport.stream(request, {
                ...options,
                onText: (delta) => {
                  emitted = true;
                  onText(delta);
                },
              });
      } catch (err) {
        const c = classifyError(err);
        const canRetry = c.retryable && attempt < policy.maxRetries && !emitted;
        const fields = {
          ...ids,
          model: request.model,
          attempt,
          errorKind: c.kind,
          ...(c.status === undefined ? {} : { upstreamStatus: c.status }),
          ...(c.requestId === undefined ? {} : { requestId: c.requestId }),
        };
        if (!canRetry) {
          logger.error({ ...fields, durationMs: Date.now() - started }, 'ai.call.failed');
          throw toAiError(c);
        }
        logger.warn(fields, 'ai.call.retry');
        await sleep(backoffDelayMs(policy, attempt, c.retryAfterMs, random));
      }
    }

    const usage = usageFromMessage(message);
    if (!priceFor(message.model).known) {
      logger.warn({ ...ids, model: message.model }, 'ai.price.unknown_model');
    }
    const costUsd = costFromMessage(message, request.model);
    await recordUsage(deps.usage, logger, {
      familyId: call.familyId,
      studentId: call.studentId,
      feature: call.feature,
      model: message.model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      cacheReadTokens: usage.cacheReadTokens,
      cacheWriteTokens: usage.cacheWrite5mTokens + usage.cacheWrite1hTokens,
      costUsd,
      requestId: message.id,
      createdAt: now(),
    });
    const refused = message.stop_reason === 'refusal';
    logger.info(
      {
        ...ids,
        model: message.model,
        requestId: message.id,
        stopReason: message.stop_reason,
        durationMs: Date.now() - started,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        cacheReadTokens: usage.cacheReadTokens,
        cacheWriteTokens: usage.cacheWrite5mTokens + usage.cacheWrite1hTokens,
        costUsd,
      },
      refused ? 'ai.call.refused' : 'ai.call.ok',
    );
    return { message, model: message.model, usage, costUsd, refused };
  }

  return {
    usage: deps.usage,
    logger,
    callClaude: (call) => run(call, undefined),
    streamClaude: (call, onText) => run(call, onText),
    async callStructured(call, schema) {
      const format = betaZodOutputFormat(schema);
      const result = await run({ ...call, outputSchema: format.schema }, undefined);
      const ids = { feature: call.feature, familyId: call.familyId, studentId: call.studentId };
      if (result.refused) {
        throw new AiError('AI_UNAVAILABLE', 'refusal', {
          retryable: false,
          requestId: result.message.id,
        });
      }
      const text = result.message.content.find((b) => b.type === 'text');
      let parsed: unknown;
      try {
        parsed = JSON.parse(text?.text ?? '');
      } catch {
        parsed = undefined;
      }
      const out = schema.safeParse(parsed);
      if (!out.success) {
        logger.error(
          { ...ids, requestId: result.message.id, stopReason: result.message.stop_reason },
          'ai.output.invalid',
        );
        throw new AiError(
          'AI_UNAVAILABLE',
          result.message.stop_reason === 'max_tokens' ? 'max_tokens' : 'invalid_output',
          { requestId: result.message.id },
        );
      }
      return { data: out.data, result };
    },
  };
}
