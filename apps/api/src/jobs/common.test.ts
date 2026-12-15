import { AiError } from '@tutoria/ai';
import { describe, expect, it } from 'vitest';
import { classifyFailure, JobFailure } from './common.ts';

const first = { retryCount: 0, retryLimit: 3 };
const last = { retryCount: 3, retryLimit: 3 };

describe('§14 material job failure handling', () => {
  it('BE-AI-02 retries AI outages until the last attempt', () => {
    const outage = new AiError('AI_UNAVAILABLE', 'overloaded');
    expect(classifyFailure(outage, first)).toEqual({ code: 'AI_UNAVAILABLE', retry: true });
    expect(classifyFailure(outage, last)).toEqual({ code: 'AI_UNAVAILABLE', retry: false });
  });

  it('BE-AI-03 a bad or refused answer is final (no paid retry)', () => {
    expect(classifyFailure(new AiError('AI_UNAVAILABLE', 'invalid_output'), first).retry).toBe(
      false,
    );
    expect(
      classifyFailure(new AiError('AI_UNAVAILABLE', 'refusal', { retryable: false }), first).retry,
    ).toBe(false);
  });

  it('BE-AI-04 the budget is final', () => {
    expect(classifyFailure(new AiError('AI_BUDGET_EXCEEDED', 'budget_exceeded'), first)).toEqual({
      code: 'AI_BUDGET_EXCEEDED',
      retry: false,
    });
  });

  it('BE-X-05 consent and missing uploads are final; unknown errors retry as INTERNAL', () => {
    expect(classifyFailure(new JobFailure('CONSENT_REQUIRED'), first)).toEqual({
      code: 'CONSENT_REQUIRED',
      retry: false,
    });
    expect(classifyFailure(new JobFailure('UPLOAD_MISSING'), first).retry).toBe(false);
    expect(classifyFailure(new Error('db down'), first)).toEqual({ code: 'INTERNAL', retry: true });
    expect(classifyFailure(new Error('db down'), last)).toEqual({ code: 'INTERNAL', retry: false });
  });
});
