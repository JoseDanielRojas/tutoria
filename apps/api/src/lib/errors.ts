import type { ErrorCode } from '@tutoria/contracts';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** Default HTTP status per error code [BE-X-04]. */
export const DEFAULT_HTTP_STATUS = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  CONSENT_REQUIRED: 403,
  RATE_LIMITED: 429,
  AI_BUDGET_EXCEEDED: 402,
  AI_UNAVAILABLE: 503,
  PIN_LOCKED: 429,
  DEVICE_REVOKED: 401,
  RECENT_AUTH_REQUIRED: 403,
  PIN_INCORRECT: 422,
  INTERNAL: 500,
} as const satisfies Record<ErrorCode, ContentfulStatusCode>;

/**
 * Typed application error (CLAUDE.md). `message` is developer-facing and must never contain
 * student content, names or emails; the app shows its own i18n text keyed by `code`.
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly httpStatus: ContentfulStatusCode;
  readonly details: unknown;

  constructor(
    code: ErrorCode,
    httpStatus: ContentfulStatusCode = DEFAULT_HTTP_STATUS[code],
    message: string = code,
    details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.details = details;
  }
}
