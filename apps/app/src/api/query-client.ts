import { focusManager, QueryClient } from '@tanstack/react-query';
import { AppState, Platform, type AppStateStatus } from 'react-native';

import { ApiFailure } from './m1';

/** Server errors and dropped connections are worth one more try; nothing else is (FE-X-02). */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) return false;
  if (!(error instanceof ApiFailure)) return false;
  const { error: apiError } = error;
  if (apiError.kind === 'offline' || apiError.kind === 'aiUnavailable') return true;
  return apiError.kind === 'unknown' && apiError.status >= 500;
}

/**
 * The app's TanStack Query client (FE-X-02). Queries keep their data 30 s fresh, retry per
 * `shouldRetry`, and refetch when the app comes back to the foreground. Query keys hold ids only,
 * never names or text, because the cache may be inspected in development tools.
 */
export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: shouldRetry, refetchOnWindowFocus: true },
      mutations: { retry: false },
    },
  });
}

/** On native, "window focus" is the app returning to the foreground (web uses the browser's). */
export function bindAppFocus(): () => void {
  if (Platform.OS === 'web') return () => undefined;
  focusManager.setEventListener((setFocused) => {
    const subscription = AppState.addEventListener('change', (status: AppStateStatus) => {
      setFocused(status === 'active');
    });
    return () => subscription.remove();
  });
  return () => focusManager.setEventListener(() => () => undefined);
}
