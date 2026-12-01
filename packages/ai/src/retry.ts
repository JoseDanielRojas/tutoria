import Anthropic from '@anthropic-ai/sdk';
import { AiError, type AiErrorKind } from './errors.ts';

/**
 * Error a transport may throw when it is not the Anthropic SDK (e.g. the Voyage fetch client or
 * test fakes). `status` is the upstream HTTP status, if any.
 */
export class TransportError extends Error {
  readonly status: number | undefined;
  readonly retryAfterMs: number | undefined;
  readonly kind: AiErrorKind | undefined;

  constructor(opts: { status?: number; retryAfterMs?: number; kind?: AiErrorKind }) {
    super(`transport error${opts.status === undefined ? '' : ` ${opts.status}`}`);
    this.name = 'TransportError';
    this.status = opts.status;
    this.retryAfterMs = opts.retryAfterMs;
    this.kind = opts.kind;
  }
}

export interface ClassifiedError {
  kind: AiErrorKind;
  retryable: boolean;
  status: number | undefined;
  retryAfterMs: number | undefined;
  requestId: string | undefined;
}

function kindForStatus(status: number): AiErrorKind {
  if (status === 429) return 'rate_limited';
  if (status === 529) return 'overloaded';
  if (status === 408) return 'timeout';
  if (status >= 500) return 'server_error';
  if (status === 401 || status === 403) return 'auth';
  return 'bad_request';
}

const RETRYABLE_KINDS: ReadonlySet<AiErrorKind> = new Set([
  'rate_limited',
  'overloaded',
  'server_error',
  'timeout',
  'connection',
]);

function retryAfterFromHeaders(headers: Headers | undefined): number | undefined {
  const raw = headers?.get('retry-after');
  if (!raw) return undefined;
  const seconds = Number(raw);
  return Number.isFinite(seconds) ? seconds * 1000 : undefined;
}

/** Maps SDK, transport and abort errors to a retry decision. Never inspects messages. */
export function classifyError(err: unknown): ClassifiedError {
  if (err instanceof AiError) {
    return {
      kind: err.kind,
      retryable: false,
      status: err.upstreamStatus,
      retryAfterMs: undefined,
      requestId: err.requestId,
    };
  }
  if (err instanceof Anthropic.APIUserAbortError) {
    return base('aborted', undefined);
  }
  if (err instanceof Anthropic.APIConnectionTimeoutError) {
    return base('timeout', undefined);
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return base('connection', undefined);
  }
  if (err instanceof Anthropic.APIError) {
    const status = typeof err.status === 'number' ? err.status : undefined;
    const kind = status === undefined ? 'connection' : kindForStatus(status);
    const headers: unknown = err.headers;
    const h = headers instanceof Headers ? headers : undefined;
    const shouldRetry = h?.get('x-should-retry');
    return {
      kind,
      // Respect the server's explicit opinion when it gives one.
      retryable:
        shouldRetry === 'false' ? false : shouldRetry === 'true' || RETRYABLE_KINDS.has(kind),
      status,
      retryAfterMs: retryAfterFromHeaders(h),
      requestId: err.requestID ?? undefined,
    };
  }
  if (err instanceof TransportError) {
    const kind = err.kind ?? (err.status === undefined ? 'connection' : kindForStatus(err.status));
    return {
      kind,
      retryable: RETRYABLE_KINDS.has(kind),
      status: err.status,
      retryAfterMs: err.retryAfterMs,
      requestId: undefined,
    };
  }
  if (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
    return base(err.name === 'TimeoutError' ? 'timeout' : 'aborted', undefined);
  }
  // Network failures from fetch surface as TypeError.
  if (err instanceof TypeError) return base('connection', undefined);
  return base('server_error', undefined);
}

function base(kind: AiErrorKind, status: number | undefined): ClassifiedError {
  return {
    kind,
    retryable: RETRYABLE_KINDS.has(kind),
    status,
    retryAfterMs: undefined,
    requestId: undefined,
  };
}

/** Converts a final (non-retried) failure into the typed error the API maps to HTTP. */
export function toAiError(c: ClassifiedError): AiError {
  const opts = {
    upstreamStatus: c.status,
    requestId: c.requestId,
  };
  if (c.kind === 'bad_request' || c.kind === 'auth') {
    // Our request or configuration is wrong; retrying later will not help.
    return new AiError('INTERNAL', c.kind, { ...opts, retryable: false });
  }
  return new AiError('AI_UNAVAILABLE', c.kind, { ...opts, retryable: c.kind !== 'aborted' });
}

export interface RetryPolicy {
  /** Retries after the first attempt (BE-AI-02: max 3). */
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  maxRetries: 3,
  baseDelayMs: 500,
  maxDelayMs: 8_000,
};

/** Exponential backoff with full jitter, or the server's `retry-after` when larger. */
export function backoffDelayMs(
  policy: RetryPolicy,
  retryIndex: number,
  retryAfterMs: number | undefined,
  random: () => number = Math.random,
): number {
  const exp = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** retryIndex);
  const jittered = Math.round(exp / 2 + (random() * exp) / 2);
  return Math.min(policy.maxDelayMs, Math.max(jittered, retryAfterMs ?? 0));
}

export type Sleep = (ms: number) => Promise<void>;

export const realSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
