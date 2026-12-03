import type { OAuthProvider } from '@/platform/auth-providers';

/** What a guardian sign-in screen can show after an auth call. Keys of `auth.errors.*`. */
export type AuthErrorKey =
  | 'invalidCredentials'
  | 'emailTaken'
  | 'weakPassword'
  | 'invalidEmail'
  | 'rateLimited'
  | 'linkInvalid'
  | 'offline'
  | 'unavailable'
  | 'unknown';

export type AuthResult = { ok: true } | { ok: false; error: AuthErrorKey } | { ok: 'cancelled' };

/** `signUp` may need the guardian to confirm the email before a session exists. */
export type SignUpResult = AuthResult | { ok: 'confirmEmail' };

/**
 * Guardian authentication (M01-R01). Screens depend on this interface only; the Supabase
 * implementation lives in `supabase-auth.ts`, and tests pass a fake.
 */
export interface AuthApi {
  signInWithPassword(email: string, password: string): Promise<AuthResult>;
  signUp(email: string, password: string): Promise<SignUpResult>;
  sendMagicLink(email: string): Promise<AuthResult>;
  signInWithProvider(provider: OAuthProvider): Promise<AuthResult>;
  /** Finishes an OAuth or magic-link redirect that came back with `?code=`. */
  completeRedirect(code: string): Promise<AuthResult>;
  /** Whether a guardian session is stored (read by the root guard, M01-R03). */
  hasSession(): Promise<boolean>;
  /**
   * Signs the guardian out on this device only; other devices keep their sessions. Used when the
   * device is unlinked (M01-R14), so a revoked device never stays in guardian mode without a PIN.
   */
  signOut(): Promise<void>;
  /** Calls `listener` when the guardian signs in or out. Returns the unsubscribe function. */
  onSessionChange(listener: (signedIn: boolean) => void): () => void;
}

/** Supabase's minimum is 6; we ask for 8 (shown as a hint on sign-up). */
export const MIN_PASSWORD_LENGTH = 8;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function isEmail(value: string): boolean {
  return EMAIL.test(value.trim());
}
