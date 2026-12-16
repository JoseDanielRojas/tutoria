import type { SupabaseClient } from '@supabase/supabase-js';
import { fetch as expoFetch } from 'expo/fetch';

import { appSupabase } from '@/features/auth/supabase-auth';
import {
  reportBlockingError,
  type BlockingError,
  type ConsentType,
} from '@/features/guard/blocking-errors';
import { logger, type Logger } from '@/lib/logger';

import { createApiClient, type ApiClient, type ApiClientOptions, type SessionEnd } from './client';
import { supabaseGuardianTokens } from './guardian-tokens';
import { createM1Api } from './m1';
import { createM3Api } from './m3';
import { createM5Api } from './m5';

/** The consents the app can route to today (M01-R16); later modules add theirs. */
const ROUTED_CONSENTS: ReadonlySet<string> = new Set<ConsentType>([
  'terms',
  'privacy_policy',
  'minor_profile',
  'ai_processing',
]);

const isRoutedConsent = (consent: string): consent is ConsentType => ROUTED_CONSENTS.has(consent);

/**
 * Where an ended session takes the app (M01-R20, design *Error mapping*):
 * - guardian `UNAUTHORIZED`: signed out on this device, so the guard shows sign-in;
 * - student `UNAUTHORIZED`: back to the profile picker;
 * - `DEVICE_REVOKED`: the unlinked state (M01-R14).
 */
export function routeSessionEnd(
  end: SessionEnd,
  signOutGuardian: () => Promise<void>,
  report: (error: BlockingError) => void = reportBlockingError,
): void {
  if (end.auth === 'guardian') {
    void signOutGuardian().catch(() => undefined);
    return;
  }
  report(
    end.reason === 'deviceRevoked' ? { code: 'DEVICE_REVOKED' } : { code: 'STUDENT_SIGNED_OUT' },
  );
}

/**
 * Reports `CONSENT_REQUIRED` to the root guard, whichever screen made the call (M01-R16). The
 * caller still gets the error, to stop its own loading state.
 */
export function withBlockingErrors(
  client: ApiClient,
  report: (error: BlockingError) => void = reportBlockingError,
): ApiClient {
  return {
    async request(request) {
      const result = await client.request(request);
      if (!result.ok && result.error.kind === 'consentRequired') {
        const { consent, studentId } = result.error;
        if (consent && isRoutedConsent(consent)) {
          report({ code: 'CONSENT_REQUIRED', consent, studentId });
        }
      }
      return result;
    },
  };
}

export interface AppClientOptions extends Partial<Omit<ApiClientOptions, 'baseUrl' | 'guardian'>> {
  /** `EXPO_PUBLIC_API_URL`, the API origin (e.g. `http://localhost:8787`). */
  baseUrl: string | undefined;
  supabase: SupabaseClient | null;
  report?: (error: BlockingError) => void;
  log?: Logger;
}

/**
 * The app's API client: Supabase guardian tokens, session ends routed by the guard, blocking
 * errors reported. Without `EXPO_PUBLIC_API_URL` every call is `unknown` (status 0), so the
 * screens show their error states instead of calling a wrong origin.
 */
export function createAppClient({
  baseUrl,
  supabase,
  report = reportBlockingError,
  log = logger,
  ...options
}: AppClientOptions): ApiClient {
  if (!baseUrl) {
    return {
      async request(request) {
        log.event('api.not_configured', { method: request.method, route: request.path });
        return { ok: false, error: { kind: 'unknown', status: 0, code: null } };
      },
    };
  }
  const signOut = async () => {
    await supabase?.auth.signOut({ scope: 'local' });
  };
  const client = createApiClient({
    // Streams the tutor's turns on iOS and Android too (M05-R04).
    streamFetch: expoFetch,
    ...options,
    baseUrl,
    guardian: supabaseGuardianTokens(supabase),
    log,
    onSessionEnd: (end) => routeSessionEnd(end, signOut, report),
  });
  return withBlockingErrors(client, report);
}

let shared: ApiClient | null = null;

/**
 * Built on the first request, so importing a screen never creates clients (tests, SSR). Exported
 * for the turn runner, which streams through it (M05-R04).
 */
export const appClient: ApiClient = {
  request(request) {
    shared ??= createAppClient({
      baseUrl: process.env.EXPO_PUBLIC_API_URL,
      supabase: appSupabase(),
    });
    return shared.request(request);
  },
};

/** The M1 endpoints the screens' APIs use by default. */
export const appM1 = createM1Api(appClient);

/** The M3 endpoints (materials) the screens use by default. */
export const appM3 = createM3Api(appClient);

/** The M5 endpoints (tutoring sessions) the screens use by default. */
export const appM5 = createM5Api(appClient);
