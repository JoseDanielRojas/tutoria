import { classifyError } from './errors';

const STUDENT = '7d0c3f2a-1b2c-4d5e-8f90-a1b2c3d4e5f6';

const body = (code: string, details?: unknown) => ({ error: { code, message: 'x', details } });

describe('M01-R20 error mapping', () => {
  it.each([
    [401, body('UNAUTHORIZED'), { kind: 'unauthorized' }],
    [401, body('DEVICE_REVOKED'), { kind: 'deviceRevoked' }],
    [
      422,
      body('PIN_INCORRECT', { attemptsRemaining: 0 }),
      { kind: 'pinIncorrect', attemptsRemaining: 0 },
    ],
    [
      429,
      body('PIN_LOCKED', { retryAfterSeconds: 840 }),
      { kind: 'pinLocked', retryAfterSeconds: 840 },
    ],
    [
      429,
      body('RATE_LIMITED', { retryAfterSeconds: 30 }),
      { kind: 'rateLimited', retryAfterSeconds: 30 },
    ],
    [403, body('RECENT_AUTH_REQUIRED'), { kind: 'recentAuthRequired' }],
    [
      409,
      body('CONFLICT', { reason: 'guardian_pin_missing' }),
      { kind: 'conflict', reason: 'guardian_pin_missing' },
    ],
    [
      403,
      body('CONSENT_REQUIRED', { consent: 'ai_processing', studentId: STUDENT }),
      { kind: 'consentRequired', consent: 'ai_processing', studentId: STUDENT },
    ],
    [
      400,
      body('VALIDATION', { fields: ['pin'] }),
      { kind: 'validation', details: { fields: ['pin'] } },
    ],
    [403, body('FORBIDDEN'), { kind: 'forbidden' }],
    [404, body('NOT_FOUND'), { kind: 'notFound' }],
    [500, body('INTERNAL'), { kind: 'unknown', status: 500, code: 'INTERNAL' }],
  ])('maps HTTP %i %j', (status, response, expected) => {
    expect(classifyError(status, response)).toEqual(expected);
  });

  it('keeps unknown codes and non-envelope bodies as unknown', () => {
    expect(classifyError(418, body('TEAPOT'))).toEqual({
      kind: 'unknown',
      status: 418,
      code: 'TEAPOT',
    });
    expect(classifyError(502, '<html>Bad gateway</html>')).toEqual({
      kind: 'unknown',
      status: 502,
      code: null,
    });
    expect(classifyError(500, null)).toEqual({ kind: 'unknown', status: 500, code: null });
    expect(classifyError(500, body('INTERNAL'))).toEqual({
      kind: 'unknown',
      status: 500,
      code: 'INTERNAL',
    });
  });

  it('M03-R18 maps the AI codes to their own kinds', () => {
    expect(classifyError(402, body('AI_BUDGET_EXCEEDED'))).toEqual({ kind: 'aiBudgetExceeded' });
    expect(classifyError(503, body('AI_UNAVAILABLE'))).toEqual({ kind: 'aiUnavailable' });
  });

  it('returns null for missing or malformed details', () => {
    expect(classifyError(422, body('PIN_INCORRECT'))).toEqual({
      kind: 'pinIncorrect',
      attemptsRemaining: null,
    });
    expect(classifyError(429, body('PIN_LOCKED', { retryAfterSeconds: -5 }))).toEqual({
      kind: 'pinLocked',
      retryAfterSeconds: null,
    });
    expect(classifyError(409, body('CONFLICT', { reason: 'other_reason' }))).toEqual({
      kind: 'conflict',
      reason: null,
    });
    expect(
      classifyError(
        403,
        body('CONSENT_REQUIRED', { consent: 'ai_processing', studentId: 'stu_1' }),
      ),
    ).toEqual({ kind: 'consentRequired', consent: null, studentId: null });
    expect(classifyError(409, body('CONFLICT', { reason: 7 }))).toEqual({
      kind: 'conflict',
      reason: null,
    });
    expect(
      classifyError(403, body('CONSENT_REQUIRED', { consent: 'terms', studentId: null })),
    ).toEqual({
      kind: 'consentRequired',
      consent: 'terms',
      studentId: null,
    });
  });

  it('M01-R20 RATE_LIMITED falls back to the Retry-After header', () => {
    expect(classifyError(429, body('RATE_LIMITED'), '45')).toEqual({
      kind: 'rateLimited',
      retryAfterSeconds: 45,
    });
    expect(classifyError(429, body('RATE_LIMITED'), 'Wed, 21 Oct 2026 07:28:00 GMT')).toEqual({
      kind: 'rateLimited',
      retryAfterSeconds: null,
    });
  });
});
