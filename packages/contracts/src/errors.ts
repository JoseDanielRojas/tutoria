// Error codes shared by the API and the app [BE-X-04].
//
// NOTE: this package is the FE/BE contract. Any change here must be reviewed by
// both developers (CLAUDE.md). Codes are the ones named in specs/backend.md BE-X-04.
import { z } from 'zod';
import { ConsentType } from './m1/common.ts';

export const ErrorCode = z.enum([
  'VALIDATION',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'CONSENT_REQUIRED',
  'RATE_LIMITED',
  'AI_BUDGET_EXCEEDED',
  'AI_UNAVAILABLE',
  /** 429, `details: PinLockedDetails` (BE-AUTH-05, BE-AUTH-10). */
  'PIN_LOCKED',
  /**
   * 401, the device is not linked to a family any more: unknown `deviceId`, wrong `deviceSecret`,
   * or a revoked device or student refresh token (BE-AUTH-05/06). The app clears its stored
   * device secret and shows the unlinked screen (M01-R14).
   */
  'DEVICE_REVOKED',
  /**
   * 422, a wrong PIN (student session login, guardian PIN verify, guardian PIN change with a
   * wrong `currentPin`). `details: PinIncorrectDetails`. Never used for session problems, so the
   * app does not refresh or sign out on it (BE-AUTH-05, BE-AUTH-09, BE-AUTH-10).
   */
  'PIN_INCORRECT',
  /** 403, changing the guardian PIN without `currentPin` needs a sign-in ≤ 5 min ago (BE-AUTH-09). */
  'RECENT_AUTH_REQUIRED',
  'INTERNAL',
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

/** Body of every non-2xx JSON response: `{ error: { code, message, details? } }` [BE-X-04]. */
export const ErrorResponse = z.object({
  error: z.object({
    code: ErrorCode,
    /** Developer-facing message. The app shows its own i18n text keyed by `code`. */
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponse>;

/** `details` of a `PIN_LOCKED` error: seconds until the lockout ends [BE-X-04]. */
export const PinLockedDetails = z.object({ retryAfterSeconds: z.number().int().positive() });
export type PinLockedDetails = z.infer<typeof PinLockedDetails>;

/** `details` of a `PIN_INCORRECT` error: wrong tries left before `PIN_LOCKED` [BE-X-04]. */
export const PinIncorrectDetails = z.object({ attemptsRemaining: z.number().int().nonnegative() });
export type PinIncorrectDetails = z.infer<typeof PinIncorrectDetails>;

/** `details` of a `RATE_LIMITED` error (also sent as the `Retry-After` header) [BE-X-07]. */
export const RateLimitedDetails = z.object({ retryAfterSeconds: z.number().int().positive() });
export type RateLimitedDetails = z.infer<typeof RateLimitedDetails>;

/** `details` of a `CONSENT_REQUIRED` error [BE-X-05]. */
export const ConsentRequiredDetails = z.object({
  consent: ConsentType,
  studentId: z.guid().nullable(),
});
export type ConsentRequiredDetails = z.infer<typeof ConsentRequiredDetails>;

/**
 * `details` of a `CONFLICT` error when a precondition is missing (BE-AUTH-04) or a tutoring
 * session or assessment cannot take the request (§6, BE-GRD-05): it is not active, another turn
 * is still running, a `clientTurnId` was reused with another input, the topic (or the exam's
 * topics) has no learning objectives, or the assessment is closed.
 */
export const ConflictDetails = z.object({
  reason: z.enum([
    'guardian_pin_missing',
    'student_pin_missing',
    'profile_exists',
    'session_not_active',
    'turn_in_progress',
    'client_turn_id_reused',
    'topic_without_objectives',
    /** The assessment was already submitted (BE-GRD-05). */
    'assessment_closed',
    /** A practice question was already answered with another answer (BE-GRD-05). */
    'already_answered',
    /** The mock exam's timer ran out (BE-GRD-05). */
    'time_expired',
  ]),
});
export type ConflictDetails = z.infer<typeof ConflictDetails>;
