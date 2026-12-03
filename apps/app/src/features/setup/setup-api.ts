/**
 * Completion signals for the "Completa la configuración" checklist (M01-R07, M01 design):
 * - `availability`: every student has study availability (`GET /v1/students/:id`).
 * - `calendar`: any calendar connection or event (M02).
 * - `studentMode`: any active device (`GET /v1/devices`).
 * - `notifications`: a push token is registered for the guardian (`POST /v1/push-tokens`).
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
