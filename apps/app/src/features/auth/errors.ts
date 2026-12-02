import type { AuthErrorKey } from './auth-api';

/** The fields of a Supabase `AuthError` we read. Never its message: it may echo the email. */
export interface AuthErrorLike {
  name?: string | undefined;
  code?: string | undefined;
  status?: number | undefined;
}

const BY_CODE: Record<string, AuthErrorKey> = {
  invalid_credentials: 'invalidCredentials',
  user_already_exists: 'emailTaken',
  email_exists: 'emailTaken',
  weak_password: 'weakPassword',
  email_address_invalid: 'invalidEmail',
  validation_failed: 'invalidEmail',
  over_email_send_rate_limit: 'rateLimited',
  over_request_rate_limit: 'rateLimited',
  flow_state_not_found: 'linkInvalid',
  flow_state_expired: 'linkInvalid',
  otp_expired: 'linkInvalid',
  bad_code_verifier: 'linkInvalid',
};

/** Maps a Supabase auth error to the message key the screen shows (M01-R17). */
export function authErrorKey(error: AuthErrorLike): AuthErrorKey {
  if (error.code && BY_CODE[error.code]) return BY_CODE[error.code] ?? 'unknown';
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) return 'offline';
  if (error.status === 429) return 'rateLimited';
  if (error.status !== undefined && error.status >= 500) return 'unavailable';
  return 'unknown';
}
