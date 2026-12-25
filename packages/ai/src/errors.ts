import type { ErrorCode } from '@tutoria/contracts';

/** Why an AI call failed. Safe to log (no content). */
export type AiErrorKind =
  | 'budget_exceeded'
  | 'rate_limited'
  | 'overloaded'
  | 'server_error'
  | 'timeout'
  | 'connection'
  | 'aborted'
  | 'bad_request'
  | 'auth'
  | 'refusal'
  | 'invalid_output'
  | 'max_tokens';

export type AiErrorCode = Extract<ErrorCode, 'AI_BUDGET_EXCEEDED' | 'AI_UNAVAILABLE' | 'INTERNAL'>;

const HTTP_STATUS: Record<AiErrorCode, number> = {
  AI_BUDGET_EXCEEDED: 402,
  AI_UNAVAILABLE: 503,
  INTERNAL: 500,
};

/**
 * Typed error thrown by packages/ai. The API maps it to `AppError(code, httpStatus)`.
 * The message is a fixed, developer-facing string: it never carries prompt or model content,
 * and the upstream error is intentionally not attached as `cause` (it can echo request data).
 */
export class AiError extends Error {
  readonly code: AiErrorCode;
  readonly kind: AiErrorKind;
  readonly httpStatus: number;
  /** Whether the client may retry the whole operation later (SSE `error.retryable`). */
  readonly retryable: boolean;
  readonly upstreamStatus: number | undefined;
  readonly requestId: string | undefined;

  constructor(
    code: AiErrorCode,
    kind: AiErrorKind,
    opts: { retryable?: boolean; upstreamStatus?: number; requestId?: string } = {},
  ) {
    super(`${code}: ${kind}`);
    this.name = 'AiError';
    this.code = code;
    this.kind = kind;
    this.httpStatus = HTTP_STATUS[code];
    this.retryable = opts.retryable ?? code === 'AI_UNAVAILABLE';
    this.upstreamStatus = opts.upstreamStatus;
    this.requestId = opts.requestId;
  }
}

export function isAiError(err: unknown): err is AiError {
  return err instanceof AiError;
}
