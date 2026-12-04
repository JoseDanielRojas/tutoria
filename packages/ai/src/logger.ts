import type { AiFeature } from './features.ts';

/**
 * Fields packages/ai may log. Ids, enums and numbers only: there is deliberately no free-text
 * field, so student messages, extracted text, prompts and model output cannot reach the logs
 * through this interface (CLAUDE.md privacy rules, BE-X-06).
 */
export interface AiLogFields {
  feature: AiFeature;
  familyId?: string | null;
  studentId?: string | null;
  model?: string;
  attempt?: number;
  requestId?: string;
  upstreamStatus?: number;
  errorKind?: string;
  stopReason?: string | null;
  durationMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  costUsd?: number;
  spentUsd?: number;
  budgetUsd?: number;
  toolName?: string;
  iterations?: number;
}

/** Event names are a closed set so call sites cannot interpolate content into the message. */
export type AiLogEvent =
  | 'ai.call.ok'
  | 'ai.call.retry'
  | 'ai.call.failed'
  | 'ai.call.refused'
  | 'ai.budget.exceeded'
  | 'ai.usage.record_failed'
  | 'ai.price.unknown_model'
  | 'ai.tool.invalid_input'
  | 'ai.output.invalid'
  | 'ai.tutor.max_iterations';

/** Structural subset of pino's Logger, so the API can pass its logger directly. */
export interface AiLogger {
  info(fields: AiLogFields, msg: AiLogEvent): void;
  warn(fields: AiLogFields, msg: AiLogEvent): void;
  error(fields: AiLogFields, msg: AiLogEvent): void;
}

export const silentLogger: AiLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};
