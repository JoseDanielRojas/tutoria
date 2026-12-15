import {
  ConflictDetails,
  ConsentRequiredDetails,
  ErrorResponse,
  PinIncorrectDetails,
  PinLockedDetails,
  RateLimitedDetails,
  type ConsentType,
} from '@tutoria/contracts';

/**
 * The one place where API error responses become app errors (M01-R20, design *Error mapping*).
 * Screens switch on `kind`; none of them read HTTP codes or the error envelope.
 *
 * The envelope is `ErrorResponse` (BE-X-04) and each code's `details` has its contract schema.
 * A body that is not an envelope, or a code the contract does not know, becomes `unknown`; a
 * `details` that does not match its schema leaves the fields it would fill `null`.
 */
export type ApiError =
  /** No response: no network, DNS, CORS or a dropped connection. */
  | { kind: 'offline' }
  /** `UNAUTHORIZED` after the one refresh: sign in again (guardian) or the picker (student). */
  | { kind: 'unauthorized' }
  /** `DEVICE_REVOKED`: the device is unlinked (M01-R14). */
  | { kind: 'deviceRevoked' }
  /** `PIN_INCORRECT`: a wrong PIN, never a session problem. */
  | { kind: 'pinIncorrect'; attemptsRemaining: number | null }
  | { kind: 'pinLocked'; retryAfterSeconds: number | null }
  | { kind: 'rateLimited'; retryAfterSeconds: number | null }
  | { kind: 'recentAuthRequired' }
  | { kind: 'conflict'; reason: ConflictDetails['reason'] | null }
  | { kind: 'consentRequired'; consent: ConsentType | null; studentId: string | null }
  | { kind: 'validation'; details: unknown }
  | { kind: 'forbidden' }
  | { kind: 'notFound' }
  /** `AI_BUDGET_EXCEEDED`: the family reached this month's AI limit (BE-AI-04, M03-R18). */
  | { kind: 'aiBudgetExceeded' }
  /** `AI_UNAVAILABLE`: the AI provider is down; try again later (M03-R15). */
  | { kind: 'aiUnavailable' }
  /**
   * Anything else: `INTERNAL`, a code or body outside the contract,
   * or a 2xx body that does not match its response schema (`code: null`).
   */
  | { kind: 'unknown'; status: number; code: string | null };

export type ApiErrorKind = ApiError['kind'];

/** A contract schema, seen structurally so the app does not import Zod itself. */
export interface Schema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

/** `details` parsed with `schema`, or `null` when it does not match. */
function detailsOf<T>(schema: Schema<T>, details: unknown): T | null {
  const parsed = schema.safeParse(details);
  return parsed.success ? parsed.data : null;
}

/** The raw code of a body outside the contract, kept only for `unknown` (never shown). */
function looseCode(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || !('error' in body)) return null;
  const { error } = body;
  if (typeof error !== 'object' || error === null || !('code' in error)) return null;
  return typeof error.code === 'string' ? error.code : null;
}

/** `Retry-After` in seconds (BE-X-07 sends it with `RATE_LIMITED`); dates are not used. */
function retryAfterHeader(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value.trim())) return null;
  const seconds = Number(value.trim());
  return seconds >= 1 ? seconds : null;
}

/**
 * Maps an error response to an `ApiError`. `retryAfter` is the `Retry-After` header, a fallback
 * for `RATE_LIMITED` without `details`.
 */
export function classifyError(
  status: number,
  body: unknown,
  retryAfter: string | null = null,
): ApiError {
  const parsed = ErrorResponse.safeParse(body);
  if (!parsed.success) return { kind: 'unknown', status, code: looseCode(body) };
  const { code, details } = parsed.data.error;
  switch (code) {
    case 'UNAUTHORIZED':
      return { kind: 'unauthorized' };
    case 'DEVICE_REVOKED':
      return { kind: 'deviceRevoked' };
    case 'PIN_INCORRECT':
      return {
        kind: 'pinIncorrect',
        attemptsRemaining: detailsOf(PinIncorrectDetails, details)?.attemptsRemaining ?? null,
      };
    case 'PIN_LOCKED':
      return {
        kind: 'pinLocked',
        retryAfterSeconds: detailsOf(PinLockedDetails, details)?.retryAfterSeconds ?? null,
      };
    case 'RATE_LIMITED':
      return {
        kind: 'rateLimited',
        retryAfterSeconds:
          detailsOf(RateLimitedDetails, details)?.retryAfterSeconds ?? retryAfterHeader(retryAfter),
      };
    case 'RECENT_AUTH_REQUIRED':
      return { kind: 'recentAuthRequired' };
    case 'CONFLICT':
      return { kind: 'conflict', reason: detailsOf(ConflictDetails, details)?.reason ?? null };
    case 'CONSENT_REQUIRED': {
      const consent = detailsOf(ConsentRequiredDetails, details);
      return {
        kind: 'consentRequired',
        consent: consent?.consent ?? null,
        studentId: consent?.studentId ?? null,
      };
    }
    case 'VALIDATION':
      return { kind: 'validation', details };
    case 'FORBIDDEN':
      return { kind: 'forbidden' };
    case 'NOT_FOUND':
      return { kind: 'notFound' };
    case 'AI_BUDGET_EXCEEDED':
      return { kind: 'aiBudgetExceeded' };
    case 'AI_UNAVAILABLE':
      return { kind: 'aiUnavailable' };
    default:
      return { kind: 'unknown', status, code };
  }
}
