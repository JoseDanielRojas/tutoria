import { createAiClient, InMemoryUsageRepository } from '@tutoria/ai';
import { FakeClaudeTransport } from '@tutoria/ai/testing';
import { createDb } from '@tutoria/db';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.ts';
import { createApiDeps } from '../deps.ts';
import { generateStudentKeys } from '../lib/auth/student-token.ts';
import { InMemoryJobQueue } from '../lib/jobs.ts';
import { createLogger } from '../lib/logger.ts';
import { InMemoryObjectStorage } from '../lib/storage.ts';
import { createTestSupabase } from '../testing/auth.ts';
import { buildOpenApiDocument } from './document.ts';
import { API_ROUTES } from './registry.ts';

// The pool connects lazily: these tests never touch the database.
const db = createDb({ connectionString: 'postgresql://unused@127.0.0.1:1/unused' });
afterAll(() => db.destroy());

async function app(openapi: boolean) {
  const supabase = await createTestSupabase();
  const logger = createLogger({ level: 'silent' });
  const api = createApiDeps({
    db,
    logger,
    supabase: supabase.config,
    studentKeys: generateStudentKeys(),
    jobs: new InMemoryJobQueue(),
    storage: new InMemoryObjectStorage(),
    // Never called: no request in these tests reaches the AI.
    ai: createAiClient({
      transport: new FakeClaudeTransport(),
      usage: new InMemoryUsageRepository(),
    }),
    openapi,
  });
  return createApp({ logger, api });
}

describe('BE-X-01 OpenAPI', () => {
  it('BE-X-01 the registry lists exactly the mounted /v1 routes', async () => {
    const mounted = new Set(
      (await app(true)).routes
        .filter((r) => r.path.startsWith('/v1/') && r.method !== 'ALL')
        .map((r) => `${r.method.toLowerCase()} ${r.path.slice(3)}`)
        .filter((r) => r !== 'get /openapi.json'),
    );
    const documented = new Set(API_ROUTES.map((r) => `${r.method} ${r.path}`));
    expect([...documented].sort()).toEqual([...mounted].sort());
  });

  it('BE-X-01 serves an OpenAPI 3.1 document generated from the contracts in development', async () => {
    const res = await (await app(true)).request('/v1/openapi.json');
    expect(res.status).toBe(200);
    const doc = (await res.json()) as {
      openapi: string;
      paths: Record<string, Record<string, { requestBody?: unknown; parameters: unknown[] }>>;
    };
    expect(doc.openapi).toBe('3.1.0');
    expect(doc.paths['/students/{id}/export']?.['post']).toBeDefined();
    expect(doc.paths['/families/me/close']?.['post']?.requestBody).toBeDefined();
    expect(doc.paths['/admin/usage']?.['get']?.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'from', in: 'query', required: true }),
      ]),
    );
    expect(JSON.stringify(doc)).not.toContain('pin_hash');
  });

  it('BE-X-01 is not served when disabled (production)', async () => {
    expect((await (await app(false)).request('/v1/openapi.json')).status).toBe(404);
  });

  it('BE-X-01 every documented schema converts to JSON Schema', () => {
    expect(() => buildOpenApiDocument()).not.toThrow();
  });
});
