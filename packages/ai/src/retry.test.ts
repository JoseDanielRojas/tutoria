import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import {
  backoffDelayMs,
  classifyError,
  DEFAULT_RETRY_POLICY,
  toAiError,
  TransportError,
} from './retry.ts';

const h = () => new Headers();

describe('BE-AI-02 error classification', () => {
  it.each([
    [new Anthropic.RateLimitError(429, undefined, 'x', h()), 'rate_limited', true],
    [new Anthropic.InternalServerError(500, undefined, 'x', h()), 'server_error', true],
    [new Anthropic.InternalServerError(529, undefined, 'x', h()), 'overloaded', true],
    [new Anthropic.APIConnectionTimeoutError({ message: 'x' }), 'timeout', true],
    [new Anthropic.APIConnectionError({ message: 'x' }), 'connection', true],
    [new Anthropic.BadRequestError(400, undefined, 'x', h()), 'bad_request', false],
    [new Anthropic.AuthenticationError(401, undefined, 'x', h()), 'auth', false],
    [new Anthropic.APIUserAbortError(), 'aborted', false],
    [new TransportError({ status: 503 }), 'server_error', true],
    [new TypeError('fetch failed'), 'connection', true],
  ] as const)('BE-AI-02 classifies %s', (err, kind, retryable) => {
    expect(classifyError(err)).toMatchObject({ kind, retryable });
  });

  it('BE-AI-02 respects x-should-retry: false', () => {
    const err = new Anthropic.InternalServerError(
      500,
      undefined,
      'x',
      new Headers({ 'x-should-retry': 'false' }),
    );
    expect(classifyError(err).retryable).toBe(false);
  });

  it('BE-AI-02 maps final failures to typed codes', () => {
    expect(
      toAiError(classifyError(new Anthropic.RateLimitError(429, undefined, 'x', h()))),
    ).toMatchObject({
      code: 'AI_UNAVAILABLE',
      httpStatus: 503,
      retryable: true,
    });
    expect(
      toAiError(classifyError(new Anthropic.BadRequestError(400, undefined, 'x', h()))),
    ).toMatchObject({
      code: 'INTERNAL',
      retryable: false,
    });
  });

  it('BE-AI-02 backoff grows exponentially and is capped', () => {
    const mid = () => 0.5;
    const delays = [0, 1, 2, 10].map((i) =>
      backoffDelayMs(DEFAULT_RETRY_POLICY, i, undefined, mid),
    );
    expect(delays[1]).toBeGreaterThan(delays[0] ?? 0);
    expect(delays[2]).toBeGreaterThan(delays[1] ?? 0);
    expect(delays[3]).toBeLessThanOrEqual(DEFAULT_RETRY_POLICY.maxDelayMs);
  });
});
