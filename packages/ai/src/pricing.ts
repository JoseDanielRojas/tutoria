import { EMBEDDINGS, MODEL_PRICES, UNKNOWN_MODEL_PRICE, type ModelPrice } from './models.ts';

/** Token counts for one model call, as stored in `ai_usage`. */
export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  /** Cache writes with the default 5-minute TTL. */
  cacheWrite5mTokens: number;
  /** Cache writes with the 1-hour TTL. */
  cacheWrite1hTokens: number;
}

export const ZERO_USAGE: TokenUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWrite5mTokens: 0,
  cacheWrite1hTokens: 0,
};

export function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    cacheWrite5mTokens: a.cacheWrite5mTokens + b.cacheWrite5mTokens,
    cacheWrite1hTokens: a.cacheWrite1hTokens + b.cacheWrite1hTokens,
  };
}

export function priceFor(model: string): { price: ModelPrice; known: boolean } {
  const price = MODEL_PRICES[model];
  return price ? { price, known: true } : { price: UNKNOWN_MODEL_PRICE, known: false };
}

/** Rounds to 6 decimals, matching `ai_usage.cost_usd numeric(12,6)`. */
export function roundUsd(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** Cost in USD of one Claude call on `model` [BE-AI-02]. */
export function claudeCostUsd(model: string, usage: TokenUsage): number {
  const { price: base } = priceFor(model);
  const totalInput =
    usage.inputTokens + usage.cacheReadTokens + usage.cacheWrite5mTokens + usage.cacheWrite1hTokens;
  const p =
    base.longContext && totalInput > base.longContext.aboveInputTokens ? base.longContext : base;
  const micro =
    usage.inputTokens * p.input +
    usage.outputTokens * p.output +
    usage.cacheReadTokens * p.cacheRead +
    usage.cacheWrite5mTokens * p.cacheWrite5m +
    usage.cacheWrite1hTokens * p.cacheWrite1h;
  return roundUsd(micro / 1e6);
}

/** Cost in USD of a Voyage embeddings call. */
export function embeddingCostUsd(totalTokens: number): number {
  return roundUsd((totalTokens * EMBEDDINGS.usdPerMTok) / 1e6);
}
