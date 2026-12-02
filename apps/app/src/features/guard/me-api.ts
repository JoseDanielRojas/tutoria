import type { GuardianSnapshot } from './resolve-route';

/** `GET /v1/me` as the guard needs it. Task 1 (API client, after #8) provides the real one. */
export interface MeApi {
  getGuardianMe(): Promise<GuardianSnapshot>;
}

/**
 * Until the API client exists, a signed-in guardian cannot be routed: the guard shows its retry
 * state instead of guessing an onboarding step.
 */
export const pendingMeApi: MeApi = {
  getGuardianMe: () =>
    Promise.reject(new Error('GET /v1/me arrives with the API client (M01 task 1)')),
};
