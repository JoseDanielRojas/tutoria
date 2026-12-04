import type { SupabaseClient } from '@supabase/supabase-js';

import type { GuardianTokens } from './client';

/** The guardian's tokens from the Supabase session (BE-X-02). Signed out without a client. */
export function supabaseGuardianTokens(client: SupabaseClient | null): GuardianTokens {
  if (!client) return { accessToken: async () => null, refresh: async () => null };
  return {
    async accessToken() {
      const { data } = await client.auth.getSession();
      return data.session?.access_token ?? null;
    },
    async refresh() {
      const { data, error } = await client.auth.refreshSession();
      return error ? null : (data.session?.access_token ?? null);
    },
  };
}
