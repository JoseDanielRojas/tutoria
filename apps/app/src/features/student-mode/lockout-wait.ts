/** The i18n key suffix and `count` for a `PIN_LOCKED` wait message. */
export interface LockoutWait {
  key: 'locked' | 'lockedHours';
  count: number;
}

/**
 * How a PIN lockout's `retryAfterSeconds` is shown (M01-R12): minutes under an hour, hours from
 * there, since repeated lockouts last 1 h and 24 h (BE-AUTH-05). Rounded up, so that trying again
 * after the time shown always works.
 */
export function lockoutWait(retryAfterSeconds: number): LockoutWait {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return minutes < 60
    ? { key: 'locked', count: minutes }
    : { key: 'lockedHours', count: Math.ceil(minutes / 60) };
}
