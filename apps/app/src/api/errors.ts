/**
 * The one place where API error responses become app errors (M01-R20, design *Error mapping*).
 * Screens switch on `kind`; none of them read HTTP codes or the error envelope.
 *
 * The envelope is `{ error: { code, message, details? } }` (BE-X-04). Until the M1 contract
 * (`ErrorResponse` and the `details` schemas in `packages/contracts`, #8) is on main, this reads
 * the code as a string and picks the few `details` fields it needs with narrow guards; any other
 * shape becomes `unknown`. Task 1b swaps the guards for the contract schemas.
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
  | { kind: 'conflict'; reason: string | null }
  | { kind: 'consentRequired'; consent: string | null; studentId: string | null }
  | { kind: 'validation'; details: unknown }
  | { kind: 'forbidden' }
  | { kind: 'notFound' }
  | { kind: 'unknown'; status: number; code: string | null };

export type ApiErrorKind = ApiError['kind'];

type Dict = Record<string, unknown>;

const isDict = (value: unknown): value is Dict =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The `code` and `details` of an error envelope, or nulls when the body is not one. */
export function readEnvelope(body: unknown): { code: string | null; details: unknown } {
  if (!isDict(body) || !isDict(body.error)) return { code: null, details: undefined };
  const { code, details } = body.error;
  return { code: typeof code === 'string' ? code : null, details };
}

function field(details: unknown, key: string): unknown {
  return isDict(details) ? details[key] : undefined;
}

function count(value: unknown, min: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= min ? value : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** `Retry-After` in seconds (BE-X-07 sends it with `RATE_LIMITED`); dates are not used. */
function retryAfterHeader(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value.trim())) return null;
  return count(Number(value.trim()), 1);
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
  const { code, details } = readEnvelope(body);
  const retry = () => count(field(details, 'retryAfterSeconds'), 1) ?? retryAfterHeader(retryAfter);
  switch (code) {
    case 'UNAUTHORIZED':
      return { kind: 'unauthorized' };
    case 'DEVICE_REVOKED':
      return { kind: 'deviceRevoked' };
    case 'PIN_INCORRECT':
      return {
        kind: 'pinIncorrect',
        attemptsRemaining: count(field(details, 'attemptsRemaining'), 0),
      };
    case 'PIN_LOCKED':
      return { kind: 'pinLocked', retryAfterSeconds: retry() };
    case 'RATE_LIMITED':
      return { kind: 'rateLimited', retryAfterSeconds: retry() };
    case 'RECENT_AUTH_REQUIRED':
      return { kind: 'recentAuthRequired' };
    case 'CONFLICT':
      return { kind: 'conflict', reason: text(field(details, 'reason')) };
    case 'CONSENT_REQUIRED':
      return {
        kind: 'consentRequired',
        consent: text(field(details, 'consent')),
        studentId: text(field(details, 'studentId')),
      };
    case 'VALIDATION':
      return { kind: 'validation', details };
    case 'FORBIDDEN':
      return { kind: 'forbidden' };
    case 'NOT_FOUND':
      return { kind: 'notFound' };
    default:
      return { kind: 'unknown', status, code };
  }
}
