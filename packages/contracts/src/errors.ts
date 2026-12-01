// Error codes shared by the API and the app [BE-X-04].
//
// NOTE: this package is the FE/BE contract. Any change here must be reviewed by
// both developers (CLAUDE.md). This file is intentionally minimal: only the
// error envelope and the codes already named in specs/backend.md and the M01
// feature spec. Endpoint schemas are added in their own contract PR.
import { z } from 'zod';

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
