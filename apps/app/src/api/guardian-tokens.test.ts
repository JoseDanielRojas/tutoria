import type { SupabaseClient } from '@supabase/supabase-js';

import { supabaseGuardianTokens } from './guardian-tokens';

function fakeClient(session: { access_token: string } | null, refreshed: unknown) {
  return {
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      refreshSession: async () => refreshed,
    },
  } as unknown as SupabaseClient;
}

describe('M01-R20 guardian tokens', () => {
  it('reads and refreshes the Supabase access token', async () => {
    const tokens = supabaseGuardianTokens(
      fakeClient(
        { access_token: 'a1' },
        { data: { session: { access_token: 'a2' } }, error: null },
      ),
    );
    await expect(tokens.accessToken()).resolves.toBe('a1');
    await expect(tokens.refresh()).resolves.toBe('a2');
  });

  it('is signed out without a session, a client or a successful refresh', async () => {
    const tokens = supabaseGuardianTokens(
      fakeClient(null, { data: { session: null }, error: { message: 'Invalid Refresh Token' } }),
    );
    await expect(tokens.accessToken()).resolves.toBeNull();
    await expect(tokens.refresh()).resolves.toBeNull();
    await expect(supabaseGuardianTokens(null).accessToken()).resolves.toBeNull();
  });
});
