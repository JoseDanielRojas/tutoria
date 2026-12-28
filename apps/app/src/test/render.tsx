import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { I18nextProvider } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { AuthApi } from '@/features/auth/auth-api';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { i18n } from '@/lib/i18n';

/** A query cache for one test: no retries, and no timers left running after it. */
export const testQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });

/** Renders with i18n (es-CR), safe-area metrics and an optional `AuthApi`. RNTL 14: async. */
export function renderWithProviders(ui: ReactElement, api?: AuthApi, client?: QueryClient) {
  return render(withProviders(ui, api, client));
}

/** The providers alone, for `rerender` (which replaces the whole tree). */
export function withProviders(ui: ReactElement, api?: AuthApi, client = testQueryClient()) {
  return (
    <I18nextProvider i18n={i18n}>
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 375, height: 812 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <QueryClientProvider client={client}>
          {api ? <AuthProvider api={api}>{ui}</AuthProvider> : ui}
        </QueryClientProvider>
      </SafeAreaProvider>
    </I18nextProvider>
  );
}

/** An `AuthApi` whose every call succeeds unless a test overrides it. */
export function fakeAuthApi(overrides: Partial<AuthApi> = {}): jest.Mocked<AuthApi> {
  const ok = async () => ({ ok: true as const });
  return {
    signInWithPassword: jest.fn(ok),
    signUp: jest.fn(ok),
    sendMagicLink: jest.fn(ok),
    signInWithProvider: jest.fn(ok),
    completeRedirect: jest.fn(ok),
    hasSession: jest.fn(async () => false),
    signOut: jest.fn(async () => undefined),
    onSessionChange: jest.fn(() => () => undefined),
    ...overrides,
  } as jest.Mocked<AuthApi>;
}
