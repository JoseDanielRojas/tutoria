import { appM1 } from '@/api/app';
import { dataOf, type M1Api } from '@/api/m1';

/**
 * Completion signals for the "Completa la configuración" checklist (M01-R07), mapped from
 * `GuardianMe.setup` in `GET /v1/me` (BE-AUTH-11):
 * - `availability`: any student has study availability rows.
 * - `calendar`: any calendar connection or school event (M02).
 * - `studentMode` (`studentModeDevice`): any non-revoked device.
 * - `notifications`: any push token for this guardian.
 */
export interface SetupStatus {
  availability: boolean;
  calendar: boolean;
  studentMode: boolean;
  notifications: boolean;
}

/** `denied`: the OS permission was refused, so nothing was registered. */
export type EnableNotificationsResult = 'enabled' | 'denied';

export interface SetupApi {
  /** Rejects on network or server errors. */
  getStatus(): Promise<SetupStatus>;
  /**
   * Asks for the OS notification permission and registers the push token (FE-NOT-01). The only
   * place that may ask for the permission besides the first completed session (M01-R08).
   */
  enableNotifications(): Promise<EnableNotificationsResult>;
}

const NOTHING_DONE: SetupStatus = {
  availability: false,
  calendar: false,
  studentMode: false,
  notifications: false,
};

/**
 * `getStatus` reads `GET /v1/me` (no `setup` before onboarding: nothing done). Push registration
 * (`expo-notifications`, `POST /v1/push-tokens`) is not in the M1 contract, so
 * `enableNotifications` rejects and the checklist keeps that step open.
 */
export function createSetupApi(m1: M1Api): SetupApi {
  return {
    async getStatus() {
      const { setup } = await dataOf(m1.guardianMe());
      if (!setup) return NOTHING_DONE;
      const { studentModeDevice, ...rest } = setup;
      return { ...rest, studentMode: studentModeDevice };
    },
    enableNotifications: () =>
      Promise.reject(new Error('Push registration is not in the M1 contract yet')),
  };
}

export const setupApi = createSetupApi(appM1);
