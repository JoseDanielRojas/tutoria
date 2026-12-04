import { useRouter } from 'expo-router';
import { useCallback } from 'react';

import { useGuard } from '@/features/guard/RouteGuard';

import { unlockGuardianMode } from './guardian-unlock';
import { needsNewPin, type ReauthReason } from './reauth-intent';

/**
 * After the exit flow's full sign-in (M01-R13): guardian mode opens on this paired device, then
 * the new-PIN screen, or the guardian home when only the session had expired. Shared by the
 * sign-in screen and `/callback` (magic link, web OAuth).
 */
export function useFinishReauth(): (reason: ReauthReason) => Promise<void> {
  const router = useRouter();
  const { refresh } = useGuard();
  return useCallback(
    async (reason: ReauthReason) => {
      unlockGuardianMode();
      await refresh();
      router.replace(
        needsNewPin(reason)
          ? { pathname: '/guardian/settings/guardian-pin', params: { mode: 'reset' } }
          : '/guardian',
      );
    },
    [router, refresh],
  );
}
