import type { AccountConsentType } from '@/features/onboarding/onboarding-api';
import type { StudentConsentType } from '@/features/students/students-api';

/** `ConsentType` in the contract (#8). */
export type ConsentType = AccountConsentType | StudentConsentType;

/**
 * API errors that take the whole app somewhere else, whichever screen made the call (M01 design,
 * error mapping):
 * - `DEVICE_REVOKED` (401): the device is no longer linked to the family (M01-R14);
 * - `CONSENT_REQUIRED` (403, `ConsentRequiredDetails`): a consent is missing (M01-R16);
 * - `STUDENT_SIGNED_OUT`: the student session could not be refreshed (`UNAUTHORIZED` after the
 *   one refresh), so the student picks their profile and types the PIN again (M01-R20).
 */
export type BlockingError =
  | { code: 'DEVICE_REVOKED' }
  | { code: 'STUDENT_SIGNED_OUT' }
  | { code: 'CONSENT_REQUIRED'; consent: ConsentType; studentId: string | null };

type Listener = (error: BlockingError) => void;

const listeners = new Set<Listener>();

/**
 * Called by the API client (`src/api/app.ts`) when a response carries a blocking error; the root guard
 * routes it. Screens that already handle `DEVICE_REVOKED` themselves call the guard directly.
 */
export function reportBlockingError(error: BlockingError): void {
  for (const listener of [...listeners]) listener(error);
}

/** Subscribes the root guard. Returns the unsubscribe function. */
export function onBlockingError(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
