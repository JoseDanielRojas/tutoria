import { describe, expect, it } from 'vitest';
import { ErrorCode, ErrorResponse } from './errors.ts';

describe('BE-X-04 error contract', () => {
  it('BE-X-04 includes every code named in specs/backend.md', () => {
    for (const code of [
      'UNAUTHORIZED',
      'FORBIDDEN',
      'NOT_FOUND',
      'VALIDATION',
      'CONSENT_REQUIRED',
      'AI_BUDGET_EXCEEDED',
      'AI_UNAVAILABLE',
      'RATE_LIMITED',
    ]) {
      expect(ErrorCode.options).toContain(code);
    }
  });

  it('BE-X-04 parses the error envelope and rejects unknown codes', () => {
    expect(ErrorResponse.parse({ error: { code: 'NOT_FOUND', message: 'x' } })).toEqual({
      error: { code: 'NOT_FOUND', message: 'x' },
    });
    expect(ErrorResponse.safeParse({ error: { code: 'NOPE', message: 'x' } }).success).toBe(false);
  });
});
