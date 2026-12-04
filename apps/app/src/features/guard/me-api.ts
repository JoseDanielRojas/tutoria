import { appM1 } from '@/api/app';
import { dataOf, type M1Api } from '@/api/m1';

import type { GuardianSnapshot } from './resolve-route';

/** `GET /v1/me` as the guard needs it. */
export interface MeApi {
  getGuardianMe(): Promise<GuardianSnapshot>;
}

/**
 * `GuardianMe` (BE-AUTH-07) mapped to what the guard reads (M01-R03). Rejects when `/v1/me`
 * cannot load: the guard shows its retry state instead of guessing an onboarding step.
 */
export function createMeApi(m1: M1Api): MeApi {
  return {
    async getGuardianMe() {
      const me = await dataOf(m1.guardianMe());
      return { hasFamily: me.family !== null, studentCount: me.students.length };
    },
  };
}

export const meApi = createMeApi(appM1);
