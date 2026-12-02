// The ONLY place where model ids live (CLAUDE.md, BE-AI-01). Prices live here too because
// they are keyed by model id; `pricing.ts` does the arithmetic.

export type ModelRole = 'TUTOR' | 'GRADER' | 'EXTRACT' | 'CLASSIFY' | 'SUMMARIZE';

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface ModelConfig {
  /** Provider model id. Callers must not hard-code ids anywhere else. */
  readonly id: string;
  /** `output_config.effort`. Set explicitly: the default differs per model. */
  readonly effort: Effort;
  /**
   * Server-side refusal fallback (BE-SAF-04). Only models that support it; the request then
   * carries the beta header in `FALLBACK_BETA` and `fallbacks: 'default'`.
   */
  readonly refusalFallback: boolean;
}

const OPUS = 'claude-opus-5-5';
const HAIKU = 'claude-haiku-5-5';

/** BE-AI-01 model routing (docs/01-stack-recommendation.md section 5). */
export const MODELS: Readonly<Record<ModelRole, ModelConfig>> = {
  TUTOR: { id: OPUS, effort: 'low', refusalFallback: true },
  GRADER: { id: OPUS, effort: 'medium', refusalFallback: true },
  EXTRACT: { id: OPUS, effort: 'medium', refusalFallback: true },
  CLASSIFY: { id: HAIKU, effort: 'low', refusalFallback: false },
  SUMMARIZE: { id: HAIKU, effort: 'low', refusalFallback: false },
};

/** Beta header that enables `fallbacks` on the Messages API. */
export const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

/** Voyage embeddings (BE-AI-01: "voyage multilingual 1024"). Confirm the model in Phase 0. */
export const EMBEDDINGS = {
  id: 'voyage-multilingual-2',
  dimensions: 1024,
  /** USD per million input tokens. */
  usdPerMTok: 0.12,
} as const;

/** USD per million tokens. `cacheWrite5m` = 1.25x input, `cacheWrite1h` = 2x input. */
export interface ModelPrice {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite5m: number;
  readonly cacheWrite1h: number;
  /** Long-prompt tier: when total input tokens exceed `aboveInputTokens`, use these rates. */
  readonly longContext?: Omit<ModelPrice, 'longContext'> & { readonly aboveInputTokens: number };
}

function price(input: number, output: number, cacheRead: number): Omit<ModelPrice, 'longContext'> {
  return { input, output, cacheRead, cacheWrite5m: input * 1.25, cacheWrite1h: input * 2 };
}

/**
 * Anthropic first-party list prices (USD / MTok), checked 2026-12. Includes the models the
 * server-side fallback may route to, so a fallback-served response is priced correctly.
 * Unknown ids are priced at `UNKNOWN_MODEL_PRICE` (the most expensive entry) and logged.
 */
export const MODEL_PRICES: Readonly<Record<string, ModelPrice>> = {
  [OPUS]: price(4, 20, 0.2),
  [HAIKU]: {
    ...price(0.1, 0.5, 0.01),
    longContext: { ...price(0.5, 2.5, 0.05), aboveInputTokens: 100_000 },
  },
  'claude-opus-5': price(5, 25, 0.5),
  'claude-opus-4-8': price(5, 25, 0.5),
  'claude-sonnet-5-5': price(2, 10, 0.1),
  'claude-sonnet-5': price(2, 10, 0.2),
};

/** Conservative price for an id missing from the table, so spend is never under-counted. */
export const UNKNOWN_MODEL_PRICE: ModelPrice = price(10, 50, 1);
