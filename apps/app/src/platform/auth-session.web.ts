import type { AuthSessionResult } from './auth-session.types';

/** Where Supabase sends the browser back after OAuth or a magic link (`/callback` on this site). */
export function authRedirectUrl(): string {
  return typeof window === 'undefined' ? '/callback' : `${window.location.origin}/callback`;
}

/**
 * On web the provider page replaces this one; the app resumes on `/callback`, so this never
 * resolves with a result.
 */
export function openAuthSession(url: string): Promise<AuthSessionResult> {
  window.location.assign(url);
  return new Promise<AuthSessionResult>(() => undefined);
}
