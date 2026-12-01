import { z } from 'zod';
import { DEFAULT_BUDGET_POLICY, type BudgetPolicy } from '../features.ts';
import { silentLogger, type AiLogger } from '../logger.ts';
import { EMBEDDINGS } from '../models.ts';
import { embeddingCostUsd } from '../pricing.ts';
import {
  backoffDelayMs,
  classifyError,
  DEFAULT_RETRY_POLICY,
  realSleep,
  toAiError,
  TransportError,
  type RetryPolicy,
  type Sleep,
} from '../retry.ts';
import { assertWithinBudget, recordUsage, type AiUsageRepository } from '../usage.ts';

export type EmbeddingInputType = 'document' | 'query';

export interface EmbeddingRequest {
  model: string;
  input: string[];
  inputType: EmbeddingInputType;
  outputDimension: number;
}

export interface EmbeddingResponse {
  embeddings: number[][];
  totalTokens: number;
}

/** Seam for the Voyage API; tests inject a fake. Implementations must not retry. */
export interface EmbeddingsTransport {
  embed(
    request: EmbeddingRequest,
    options: { timeoutMs: number; signal?: AbortSignal },
  ): Promise<EmbeddingResponse>;
}

const VoyageResponse = z.object({
  data: z.array(z.object({ embedding: z.array(z.number()), index: z.number().int() })),
  usage: z.object({ total_tokens: z.number().int() }),
});

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

/** Voyage embeddings over `fetch` (no SDK dependency). */
export function createVoyageTransport(opts: {
  apiKey: string;
  baseUrl?: string;
  fetch?: FetchLike;
}): EmbeddingsTransport {
  const doFetch: FetchLike = opts.fetch ?? ((input, init) => fetch(input, init));
  const url = `${opts.baseUrl ?? 'https://api.voyageai.com'}/v1/embeddings`;
  return {
    async embed(request, options) {
      const signals = [AbortSignal.timeout(options.timeoutMs)];
      if (options.signal) signals.push(options.signal);
      const res = await doFetch(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${opts.apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: request.model,
          input: request.input,
          input_type: request.inputType,
          output_dimension: request.outputDimension,
        }),
        signal: AbortSignal.any(signals),
      });
      if (!res.ok) {
        const retryAfter = Number(res.headers.get('retry-after'));
        throw new TransportError({
          status: res.status,
          ...(Number.isFinite(retryAfter) && retryAfter > 0
            ? { retryAfterMs: retryAfter * 1000 }
            : {}),
        });
      }
      const parsed = VoyageResponse.safeParse(await res.json());
      if (!parsed.success) throw new TransportError({ kind: 'invalid_output' });
      const ordered = [...parsed.data.data].sort((a, b) => a.index - b.index);
      return {
        embeddings: ordered.map((d) => d.embedding),
        totalTokens: parsed.data.usage.total_tokens,
      };
    },
  };
}

export interface EmbedCall {
  familyId: string | null;
  studentId: string | null;
  texts: string[];
  inputType: EmbeddingInputType;
  budget?: BudgetPolicy;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface Embedder {
  /** Embeds texts with the configured Voyage model; meters `ai_usage` (feature `embed`). */
  embed(call: EmbedCall): Promise<number[][]>;
}

export function createEmbedder(deps: {
  transport: EmbeddingsTransport;
  usage: AiUsageRepository;
  logger?: AiLogger;
  now?: () => Date;
  sleep?: Sleep;
  random?: () => number;
  retry?: RetryPolicy;
}): Embedder {
  const logger = deps.logger ?? silentLogger;
  const now = deps.now ?? (() => new Date());
  const sleep = deps.sleep ?? realSleep;
  const policy = deps.retry ?? DEFAULT_RETRY_POLICY;
  return {
    async embed(call) {
      const ids = { feature: 'embed' as const, familyId: call.familyId, studentId: call.studentId };
      if (call.texts.length === 0) return [];
      await assertWithinBudget(deps.usage, logger, {
        ...ids,
        policy: call.budget ?? DEFAULT_BUDGET_POLICY.embed,
        at: now(),
      });
      const request: EmbeddingRequest = {
        model: EMBEDDINGS.id,
        input: call.texts,
        inputType: call.inputType,
        outputDimension: EMBEDDINGS.dimensions,
      };
      let response: EmbeddingResponse | undefined;
      for (let attempt = 0; response === undefined; attempt++) {
        try {
          response = await deps.transport.embed(request, {
            timeoutMs: call.timeoutMs ?? 30_000,
            ...(call.signal === undefined ? {} : { signal: call.signal }),
          });
        } catch (err) {
          const c = classifyError(err);
          const fields = { ...ids, model: request.model, attempt, errorKind: c.kind };
          if (!c.retryable || attempt >= policy.maxRetries) {
            logger.error(fields, 'ai.call.failed');
            throw toAiError(c);
          }
          logger.warn(fields, 'ai.call.retry');
          await sleep(backoffDelayMs(policy, attempt, c.retryAfterMs, deps.random));
        }
      }
      if (
        response.embeddings.length !== call.texts.length ||
        response.embeddings.some((e) => e.length !== EMBEDDINGS.dimensions)
      ) {
        throw toAiError({
          kind: 'invalid_output',
          retryable: false,
          status: undefined,
          retryAfterMs: undefined,
          requestId: undefined,
        });
      }
      const costUsd = embeddingCostUsd(response.totalTokens);
      await recordUsage(deps.usage, logger, {
        familyId: call.familyId,
        studentId: call.studentId,
        feature: 'embed',
        model: request.model,
        inputTokens: response.totalTokens,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costUsd,
        requestId: null,
        createdAt: now(),
      });
      logger.info(
        { ...ids, model: request.model, inputTokens: response.totalTokens, costUsd },
        'ai.call.ok',
      );
      return response.embeddings;
    },
  };
}
