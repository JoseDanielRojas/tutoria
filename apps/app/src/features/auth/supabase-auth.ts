import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { authRedirectUrl, openAuthSession } from '@/platform/auth-session';
import { secureStore } from '@/platform/secure-store';

import type { AuthApi, AuthResult } from './auth-api';
import { authErrorKey, type AuthErrorLike } from './errors';

/** One Supabase client per app. `null` when the env vars are missing (e.g. a fresh checkout). */
export function createSupabase(
  url = process.env.EXPO_PUBLIC_SUPABASE_URL,
  anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
): SupabaseClient | null {
  if (!url || !anonKey) return null;
  return createClient(url, anonKey, {
    auth: {
      storage: secureStore,
      persistSession: true,
      autoRefreshToken: true,
      // The app reads `?code=` itself on `/callback` (web and native alike).
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });
}

let shared: SupabaseClient | null | undefined;

/**
 * The app's one Supabase client, shared by `AuthProvider` and the API client so a single refresh
 * loop owns the guardian session. Built on first use.
 */
export function appSupabase(): SupabaseClient | null {
  if (shared === undefined) shared = createSupabase();
  return shared;
}

function fail(error: AuthErrorLike): AuthResult {
  return { ok: false, error: authErrorKey(error) };
}

/** `AuthApi` backed by Supabase Auth (M01-R01). */
export function supabaseAuth(client: SupabaseClient | null): AuthApi {
  if (!client) {
    const unavailable = async (): Promise<AuthResult> => ({ ok: false, error: 'unavailable' });
    return {
      signInWithPassword: unavailable,
      signUp: unavailable,
      sendMagicLink: unavailable,
      signInWithProvider: unavailable,
      completeRedirect: unavailable,
      hasSession: async () => false,
      signOut: async () => undefined,
      onSessionChange: () => () => undefined,
    };
  }

  const completeRedirect = async (code: string): Promise<AuthResult> => {
    const { error } = await client.auth.exchangeCodeForSession(code);
    return error ? fail(error) : { ok: true };
  };

  return {
    async signInWithPassword(email, password) {
      const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
      return error ? fail(error) : { ok: true };
    },

    async signUp(email, password) {
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: authRedirectUrl() },
      });
      if (error) return fail(error);
      // With email confirmation on, Supabase hides an existing account behind an empty identity list.
      if (data.user && data.user.identities?.length === 0)
        return { ok: false, error: 'emailTaken' };
      return data.session ? { ok: true } : { ok: 'confirmEmail' };
    },

    async sendMagicLink(email) {
      const { error } = await client.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: authRedirectUrl(), shouldCreateUser: true },
      });
      return error ? fail(error) : { ok: true };
    },

    async signInWithProvider(provider) {
      const { data, error } = await client.auth.signInWithOAuth({
        provider,
        options: { redirectTo: authRedirectUrl(), skipBrowserRedirect: true },
      });
      if (error) return fail(error);
      const session = await openAuthSession(data.url);
      if (session.type !== 'success') return { ok: 'cancelled' };
      const code = new URL(session.url).searchParams.get('code');
      return code ? completeRedirect(code) : { ok: false, error: 'linkInvalid' };
    },

    completeRedirect,

    async hasSession() {
      const { data } = await client.auth.getSession();
      return data.session !== null;
    },

    async signOut() {
      // `local`: only this device. The stored session is removed even if the request fails.
      await client.auth.signOut({ scope: 'local' });
    },

    onSessionChange(listener) {
      const { data } = client.auth.onAuthStateChange((_event, session) =>
        listener(session !== null),
      );
      return () => data.subscription.unsubscribe();
    },
  };
}
