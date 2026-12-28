import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AiError } from '../errors.ts';
import { FALLBACK_BETA, MODELS } from '../models.ts';
import { claudeCostUsd } from '../pricing.ts';
import {
  CapturingLogger,
  FakeClaudeTransport,
  fakeMessage,
  noSleep,
  textBlock,
} from '../testing/fakes.ts';
import { InMemoryUsageRepository } from '../usage.ts';
import { buildClaudeRequest, createAiClient, type ClaudeCall } from './client.ts';

const FAMILY = '00000000-0000-4000-8000-00000000000f';
const STUDENT = '00000000-0000-4000-8000-00000000000s';

function setup(steps: ConstructorParameters<typeof FakeClaudeTransport>[0] = []) {
  const transport = new FakeClaudeTransport(steps);
  const usage = new InMemoryUsageRepository({ [FAMILY]: 20 });
  const logger = new CapturingLogger();
  const sleep = vi.fn((_ms: number) => noSleep());
  const ai = createAiClient({
    transport,
    usage,
    logger,
    sleep,
    random: () => 0.5,
    now: () => new Date('2026-12-01T12:00:00Z'),
  });
  return { transport, usage, logger, sleep, ai };
}

function call(overrides: Partial<ClaudeCall> = {}): ClaudeCall {
  return {
    feature: 'tutor_turn',
    familyId: FAMILY,
    studentId: STUDENT,
    system: { stable: 'RULES', context: 'CONTEXT' },
    messages: [{ role: 'user', content: 'hola' }],
    ...overrides,
  };
}

function rateLimit() {
  return new Anthropic.RateLimitError(429, undefined, 'rate limited', new Headers());
}

describe('BE-AI-02 callClaude request building', () => {
  it('BE-AI-01 BE-AI-02 routes the feature to its model and effort', () => {
    const req = buildClaudeRequest(call({ feature: 'safety' }));
    expect(req.model).toBe(MODELS.CLASSIFY.id);
    expect(req.output_config?.effort).toBe(MODELS.CLASSIFY.effort);
    const tutor = buildClaudeRequest(call());
    expect(tutor.model).toBe(MODELS.TUTOR.id);
    expect(tutor.output_config?.effort).toBe('low');
  });

  it('BE-AI-02 caches system and context, and puts volatile data after the last breakpoint', () => {
    const req = buildClaudeRequest(
      call({
        messages: [
          { role: 'user', content: 'previous' },
          { role: 'assistant', content: 'answer' },
          { role: 'user', content: 'new message' },
          { role: 'system', content: 'DIRECTIVE step: explain' },
        ],
      }),
    );
    expect(req.system).toEqual([
      { type: 'text', text: 'RULES', cache_control: { type: 'ephemeral' } },
      { type: 'text', text: 'CONTEXT', cache_control: { type: 'ephemeral' } },
    ]);
    const last = req.messages[req.messages.length - 1];
    expect(last).toEqual({ role: 'system', content: 'DIRECTIVE step: explain' });
    expect(req.messages[2]).toEqual({
      role: 'user',
      content: [{ type: 'text', text: 'new message', cache_control: { type: 'ephemeral' } }],
    });
    // Earlier user turns are untouched (the breakpoint moves forward each turn).
    expect(req.messages[0]).toEqual({ role: 'user', content: 'previous' });
  });

  it('BE-SAF-04 BE-AI-02 enables server-side refusal fallbacks only where supported', () => {
    const tutor = buildClaudeRequest(call());
    expect(tutor.betas).toEqual([FALLBACK_BETA]);
    expect(tutor.fallbacks).toBe('default');
    const haiku = buildClaudeRequest(call({ feature: 'classify' }));
    expect(haiku.betas).toBeUndefined();
    expect(haiku.fallbacks).toBeUndefined();
  });

  it('BE-AI-03 uses auto tool choice (forced tool use is rejected) and json_schema output', () => {
    const req = buildClaudeRequest(
      call({
        tools: [{ name: 't', input_schema: { type: 'object' }, strict: true }],
        outputSchema: { type: 'object' },
      }),
    );
    expect(req.tool_choice).toEqual({ type: 'auto' });
    expect(req.output_config?.format).toEqual({ type: 'json_schema', schema: { type: 'object' } });
  });

  it('BE-AI-02 does not mutate the caller messages', () => {
    const messages = [{ role: 'user' as const, content: 'hola' }];
    buildClaudeRequest(call({ messages }));
    expect(messages).toEqual([{ role: 'user', content: 'hola' }]);
  });
});

describe('BE-AI-04 budget enforcement', () => {
  it('BE-AI-04 returns AI_BUDGET_EXCEEDED without calling Claude when the family is over budget', async () => {
    const { ai, transport, usage } = setup([fakeMessage()]);
    usage.setBudget(FAMILY, 1);
    await usage.record({
      familyId: FAMILY,
      studentId: STUDENT,
      feature: 'tutor_turn',
      model: MODELS.TUTOR.id,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costUsd: 1.0,
      requestId: null,
      createdAt: new Date('2026-12-01T00:00:00Z'),
    });
    const err = await ai.callClaude(call()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiError);
    expect((err as AiError).code).toBe('AI_BUDGET_EXCEEDED');
    expect((err as AiError).httpStatus).toBe(402);
    expect(transport.calls).toHaveLength(0);
  });

  it('BE-AI-04 only counts the current month', async () => {
    const { ai, usage } = setup([fakeMessage()]);
    usage.setBudget(FAMILY, 1);
    await usage.record({
      familyId: FAMILY,
      studentId: null,
      feature: 'extract',
      model: MODELS.EXTRACT.id,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costUsd: 5,
      requestId: null,
      createdAt: new Date('2026-11-30T23:00:00Z'),
    });
    await expect(ai.callClaude(call())).resolves.toBeDefined();
  });

  it('BE-AI-04 lets an in-progress session finish over budget', async () => {
    const { ai, usage } = setup([fakeMessage()]);
    usage.setBudget(FAMILY, 0);
    const res = await ai.callClaude(call({ budget: 'in_progress_session' }));
    expect(res.refused).toBe(false);
    expect(usage.rows).toHaveLength(1);
  });

  it('BE-SAF-01 BE-AI-04 never blocks the safety pre-screen on budget', async () => {
    const { ai, usage } = setup([fakeMessage({ model: MODELS.CLASSIFY.id })]);
    usage.setBudget(FAMILY, 0);
    await expect(ai.callClaude(call({ feature: 'safety' }))).resolves.toBeDefined();
  });
});

describe('BE-AI-02 usage recording', () => {
  it('BE-AI-02 writes one ai_usage row with tokens and cost per call', async () => {
    const msg = fakeMessage({
      inputTokens: 1200,
      outputTokens: 300,
      cacheReadTokens: 5000,
      cacheWriteTokens: 800,
    });
    const { ai, usage } = setup([msg]);
    const res = await ai.callClaude(call());
    expect(usage.rows).toHaveLength(1);
    const row = usage.rows[0];
    const expected = claudeCostUsd(MODELS.TUTOR.id, {
      inputTokens: 1200,
      outputTokens: 300,
      cacheReadTokens: 5000,
      cacheWrite5mTokens: 800,
      cacheWrite1hTokens: 0,
    });
    expect(row).toMatchObject({
      familyId: FAMILY,
      studentId: STUDENT,
      feature: 'tutor_turn',
      model: MODELS.TUTOR.id,
      inputTokens: 1200,
      outputTokens: 300,
      cacheReadTokens: 5000,
      cacheWriteTokens: 800,
      costUsd: expected,
      requestId: msg.id,
    });
    expect(res.costUsd).toBe(expected);
    expect(expected).toBeGreaterThan(0);
  });

  it('BE-AI-02 prices fallback iterations at the model that served them', async () => {
    const msg = fakeMessage({
      model: 'claude-opus-4-8',
      iterations: [
        {
          type: 'message',
          model: null,
          input_tokens: 1000,
          output_tokens: 10,
          cache_read_input_tokens: 0,
          cache_creation_input_tokens: 0,
          cache_creation: null,
        },
        {
          type: 'fallback_message',
          model: 'claude-opus-4-8',
          input_tokens: 1000,
          output_tokens: 100,
          cache_read_input_tokens: 0,
          cache_creation_input_tokens: 0,
          cache_creation: null,
        },
      ],
    });
    const { ai, usage } = setup([msg]);
    await ai.callClaude(call());
    const first = claudeCostUsd(MODELS.TUTOR.id, {
      inputTokens: 1000,
      outputTokens: 10,
      cacheReadTokens: 0,
      cacheWrite5mTokens: 0,
      cacheWrite1hTokens: 0,
    });
    const second = claudeCostUsd('claude-opus-4-8', {
      inputTokens: 1000,
      outputTokens: 100,
      cacheReadTokens: 0,
      cacheWrite5mTokens: 0,
      cacheWrite1hTokens: 0,
    });
    expect(usage.rows[0]?.costUsd).toBeCloseTo(first + second, 6);
  });

  it('BE-AI-02 a metering failure is logged and does not fail the call', async () => {
    const { transport, logger } = setup([fakeMessage()]);
    const failing = new InMemoryUsageRepository();
    failing.record = () => Promise.reject(new Error('db down'));
    const ai = createAiClient({ transport, usage: failing, logger, sleep: noSleep });
    await expect(ai.callClaude(call())).resolves.toBeDefined();
    expect(logger.entries.map((e) => e.msg)).toContain('ai.usage.record_failed');
  });

  it('BE-AI-02 does not record usage when the call fails', async () => {
    const { ai, usage } = setup([
      { throws: new Anthropic.BadRequestError(400, undefined, 'bad', new Headers()) },
    ]);
    await expect(ai.callClaude(call())).rejects.toBeInstanceOf(AiError);
    expect(usage.rows).toHaveLength(0);
  });
});

describe('BE-AI-02 retries and timeouts', () => {
  it('BE-AI-02 retries 429 and 5xx with backoff, then succeeds', async () => {
    const { ai, transport, sleep } = setup([
      { throws: rateLimit() },
      { throws: new Anthropic.InternalServerError(500, undefined, 'boom', new Headers()) },
      fakeMessage(),
    ]);
    await ai.callClaude(call());
    expect(transport.calls).toHaveLength(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    const [first, second] = sleep.mock.calls.map((c) => c[0]);
    expect(second).toBeGreaterThan(first ?? 0);
  });

  it('BE-AI-02 gives up after 3 retries with AI_UNAVAILABLE (retryable)', async () => {
    const { ai, transport } = setup([
      { throws: rateLimit() },
      { throws: rateLimit() },
      { throws: rateLimit() },
      { throws: rateLimit() },
      fakeMessage(),
    ]);
    const err = (await ai.callClaude(call()).catch((e: unknown) => e)) as AiError;
    expect(err).toBeInstanceOf(AiError);
    expect(err.code).toBe('AI_UNAVAILABLE');
    expect(err.kind).toBe('rate_limited');
    expect(err.retryable).toBe(true);
    expect(transport.calls).toHaveLength(4);
  });

  it('BE-AI-02 maps timeouts and connection errors to AI_UNAVAILABLE after retrying', async () => {
    const timeout = () => new Anthropic.APIConnectionTimeoutError({ message: 'timeout' });
    const { ai, transport } = setup([
      { throws: timeout() },
      { throws: timeout() },
      { throws: timeout() },
      { throws: timeout() },
    ]);
    const err = (await ai
      .callClaude(call({ timeoutMs: 1234 }))
      .catch((e: unknown) => e)) as AiError;
    expect(err.code).toBe('AI_UNAVAILABLE');
    expect(err.kind).toBe('timeout');
    expect(transport.calls).toHaveLength(4);
    expect(transport.calls[0]?.options.timeoutMs).toBe(1234);
  });

  it('BE-AI-02 does not retry a 400 and reports INTERNAL', async () => {
    const { ai, transport } = setup([
      { throws: new Anthropic.BadRequestError(400, undefined, 'bad', new Headers()) },
      fakeMessage(),
    ]);
    const err = (await ai.callClaude(call()).catch((e: unknown) => e)) as AiError;
    expect(err.code).toBe('INTERNAL');
    expect(err.retryable).toBe(false);
    expect(transport.calls).toHaveLength(1);
  });

  it('BE-AI-02 honours retry-after when larger than the backoff', async () => {
    const headers = new Headers({ 'retry-after': '5' });
    const { ai, sleep } = setup([
      { throws: new Anthropic.RateLimitError(429, undefined, 'rate', headers) },
      fakeMessage(),
    ]);
    await ai.callClaude(call());
    expect(sleep).toHaveBeenCalledWith(5000);
  });

  it('BE-AI-02 BE-TUT-01 streams deltas and retries a stream that failed before any delta', async () => {
    const { ai, transport } = setup([
      { throws: rateLimit() },
      fakeMessage({ content: [textBlock('¡Hola, Sofi! Vamos a repasar.')] }),
    ]);
    const deltas: string[] = [];
    const res = await ai.streamClaude(call(), (d) => deltas.push(d));
    expect(deltas.join('')).toBe('¡Hola, Sofi! Vamos a repasar.');
    expect(transport.calls.every((c) => c.streamed)).toBe(true);
    expect(res.message.stop_reason).toBe('end_turn');
  });

  it('BE-AI-02 never retries a stream after text was sent to the client', async () => {
    const { ai, transport } = setup([
      fakeMessage({ content: [textBlock('texto largo que se corta')] }),
      fakeMessage(),
    ]);
    transport.failMidStreamWith = new Anthropic.APIConnectionError({ message: 'reset' });
    const err = (await ai
      .streamClaude(call(), () => undefined)
      .catch((e: unknown) => e)) as AiError;
    expect(err.code).toBe('AI_UNAVAILABLE');
    expect(transport.calls).toHaveLength(1);
  });
});

describe('BE-AI-03 structured output and refusals', () => {
  const Schema = z.object({
    subjectCode: z.string().nullable(),
    confidence: z.number().min(0).max(1),
  });

  it('BE-AI-03 parses and validates JSON output with Zod', async () => {
    const { ai, transport } = setup([
      fakeMessage({ content: [textBlock('{"subjectCode":"MAT","confidence":0.9}')] }),
    ]);
    const { data } = await ai.callStructured(call({ feature: 'classify' }), Schema);
    expect(data).toEqual({ subjectCode: 'MAT', confidence: 0.9 });
    expect(transport.calls[0]?.request.output_config?.format?.type).toBe('json_schema');
  });

  it('BE-AI-03 rejects output that does not match the schema', async () => {
    const { ai, usage } = setup([
      fakeMessage({ content: [textBlock('{"subjectCode":"MAT","confidence":7}')] }),
    ]);
    const err = (await ai
      .callStructured(call({ feature: 'classify' }), Schema)
      .catch((e: unknown) => e)) as AiError;
    expect(err.kind).toBe('invalid_output');
    // Tokens were spent, so usage is still recorded.
    expect(usage.rows).toHaveLength(1);
  });

  it('BE-SAF-04 flags refusals instead of returning partial content', async () => {
    const { ai, logger } = setup([fakeMessage({ stopReason: 'refusal', content: [] })]);
    const res = await ai.callClaude(call());
    expect(res.refused).toBe(true);
    expect(logger.entries.map((e) => e.msg)).toContain('ai.call.refused');
  });
});
