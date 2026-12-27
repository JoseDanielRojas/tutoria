import { describe, expect, it, vi } from 'vitest';
import { AiError } from '../errors.ts';
import { EMBEDDINGS } from '../models.ts';
import { embeddingCostUsd } from '../pricing.ts';
import { TransportError } from '../retry.ts';
import { FakeEmbeddingsTransport, noSleep } from '../testing/fakes.ts';
import { InMemoryUsageRepository } from '../usage.ts';
import { createEmbedder, createVoyageTransport, type FetchLike } from './client.ts';

const FAMILY = 'fam-1';

describe('BE-ING-06 BE-AI-02 Voyage embedder', () => {
  it('BE-AI-01 embeds with the configured model and 1024 dimensions and meters ai_usage', async () => {
    const transport = new FakeEmbeddingsTransport();
    const usage = new InMemoryUsageRepository({ [FAMILY]: 20 });
    const embedder = createEmbedder({ transport, usage, sleep: noSleep });
    const vectors = await embedder.embed({
      familyId: FAMILY,
      studentId: 'stu',
      texts: ['uno', 'dos'],
      inputType: 'document',
    });
    expect(vectors).toHaveLength(2);
    expect(vectors[0]).toHaveLength(EMBEDDINGS.dimensions);
    expect(transport.calls[0]).toMatchObject({ model: EMBEDDINGS.id, outputDimension: 1024 });
    expect(usage.rows[0]).toMatchObject({
      feature: 'embed',
      model: EMBEDDINGS.id,
      familyId: FAMILY,
    });
    expect(usage.rows[0]?.costUsd).toBe(embeddingCostUsd(usage.rows[0]?.inputTokens ?? 0));
  });

  it('BE-AI-04 blocks embeddings for a family over budget', async () => {
    const usage = new InMemoryUsageRepository({ [FAMILY]: 0 });
    const embedder = createEmbedder({
      transport: new FakeEmbeddingsTransport(),
      usage,
      sleep: noSleep,
    });
    await expect(
      embedder.embed({ familyId: FAMILY, studentId: null, texts: ['x'], inputType: 'query' }),
    ).rejects.toMatchObject({ code: 'AI_BUDGET_EXCEEDED' });
  });

  it('BE-AI-02 retries 429/5xx then fails with AI_UNAVAILABLE', async () => {
    const transport = new FakeEmbeddingsTransport([
      new TransportError({ status: 429 }),
      new TransportError({ status: 503 }),
      new TransportError({ status: 500 }),
      new TransportError({ status: 502 }),
    ]);
    const embedder = createEmbedder({
      transport,
      usage: new InMemoryUsageRepository(),
      sleep: noSleep,
    });
    const err = (await embedder
      .embed({ familyId: null, studentId: null, texts: ['x'], inputType: 'query' })
      .catch((e: unknown) => e)) as AiError;
    expect(err).toBeInstanceOf(AiError);
    expect(err.code).toBe('AI_UNAVAILABLE');
    expect(transport.calls).toHaveLength(4);
  });

  it('BE-AI-02 the fetch transport sends the documented request and parses the response', async () => {
    const fetchMock = vi.fn<FetchLike>(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            data: [
              { embedding: [0.2], index: 1 },
              { embedding: [0.1], index: 0 },
            ],
            usage: { total_tokens: 7 },
          }),
          { status: 200 },
        ),
      ),
    );
    const transport = createVoyageTransport({ apiKey: 'test-key', fetch: fetchMock });
    const res = await transport.embed(
      { model: EMBEDDINGS.id, input: ['a', 'b'], inputType: 'document', outputDimension: 1024 },
      { timeoutMs: 1000 },
    );
    expect(res).toEqual({ embeddings: [[0.1], [0.2]], totalTokens: 7 });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://api.voyageai.com/v1/embeddings');
    expect(JSON.parse(typeof init?.body === 'string' ? init.body : '')).toEqual({
      model: EMBEDDINGS.id,
      input: ['a', 'b'],
      input_type: 'document',
      output_dimension: 1024,
    });
  });

  it('BE-AI-02 the fetch transport turns HTTP errors into retryable transport errors', async () => {
    const transport = createVoyageTransport({
      apiKey: 'k',
      fetch: () =>
        Promise.resolve(new Response('{}', { status: 429, headers: { 'retry-after': '2' } })),
    });
    await expect(
      transport.embed(
        { model: EMBEDDINGS.id, input: ['a'], inputType: 'query', outputDimension: 1024 },
        { timeoutMs: 1000 },
      ),
    ).rejects.toMatchObject({ status: 429, retryAfterMs: 2000 });
  });
});
