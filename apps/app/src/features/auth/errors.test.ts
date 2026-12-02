import { authErrorKey } from './errors';

describe('M01-R17 Supabase auth errors map to message keys', () => {
  it.each([
    ['invalid_credentials', 'invalidCredentials'],
    ['user_already_exists', 'emailTaken'],
    ['weak_password', 'weakPassword'],
    ['over_email_send_rate_limit', 'rateLimited'],
    ['otp_expired', 'linkInvalid'],
    ['bad_code_verifier', 'linkInvalid'],
  ])('M01-R17 code %s maps to %s', (code, key) => {
    expect(authErrorKey({ code, status: 400 })).toBe(key);
  });

  it('M01-R17 network failures are offline', () => {
    expect(authErrorKey({ name: 'AuthRetryableFetchError', status: 0 })).toBe('offline');
  });

  it('M01-R17 falls back on the HTTP status', () => {
    expect(authErrorKey({ status: 429 })).toBe('rateLimited');
    expect(authErrorKey({ status: 503 })).toBe('unavailable');
    expect(authErrorKey({ code: 'something_new', status: 400 })).toBe('unknown');
  });
});
