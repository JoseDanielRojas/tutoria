/**
 * Completion signals for the "Completa la configuración" checklist (M01-R07). Task 1 maps them
 * from `GuardianMe.setup` in `GET /v1/me` (BE-AUTH-11, #8):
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

/**
 * Until task 1 provides the API client: the status cannot load (the panel shows its retry state).
 * `expo-notifications` and `POST /v1/push-tokens` are wired with the client too.
 */
export const pendingSetupApi: SetupApi = {
  getStatus: () =>
    Promise.reject(new Error('Setup status arrives with the API client (M01 task 1)')),
  enableNotifications: () =>
    Promise.reject(new Error('Push registration arrives with the API client (M01 task 1)')),
};
