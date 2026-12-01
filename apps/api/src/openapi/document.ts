// OpenAPI 3.1 document generated from the Zod contracts [BE-X-01]. Zod 4's built-in
// `z.toJSONSchema` emits JSON Schema 2020-12, which OpenAPI 3.1 uses natively, so no extra
// library is needed. Served at `GET /v1/openapi.json` in development only.
import { ErrorResponse } from '@tutoria/contracts';
import { z } from 'zod';
import { API_ROUTES, type ApiRoute } from './registry.ts';

type JsonSchema = Record<string, unknown>;

function schemaOf(schema: z.ZodType, io: 'input' | 'output'): JsonSchema {
  const json = z.toJSONSchema(schema, { io, unrepresentable: 'any', target: 'draft-2020-12' });
  delete json['$schema'];
  return json;
}

const AUTH_DESCRIPTION: Record<ApiRoute['auth'], string> = {
  public: 'No authentication.',
  device: 'No bearer token: the paired device secret / refresh token is in the body.',
  guardian: 'Guardian (Supabase JWT).',
  new_guardian: 'Signed-in Supabase user without a profile yet.',
  student: 'Student token (EdDSA, 15 min).',
  'guardian|student': 'Guardian or student token.',
  admin: 'Platform admin (Supabase JWT, profiles.role = admin).',
};

/** `/students/:id` → `/students/{id}`. */
function openApiPath(path: string): string {
  return path.replace(/:([A-Za-z]+)/g, '{$1}');
}

function queryParameters(schema: z.ZodType | undefined): JsonSchema[] {
  if (!schema) return [];
  const json = schemaOf(schema, 'input');
  const props = (json['properties'] ?? {}) as Record<string, JsonSchema>;
  const required = new Set((json['required'] ?? []) as string[]);
  return Object.entries(props).map(([name, s]) => ({
    name,
    in: 'query',
    required: required.has(name),
    schema: s,
  }));
}

export function buildOpenApiDocument(routes: readonly ApiRoute[] = API_ROUTES): JsonSchema {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const route of routes) {
    const path = openApiPath(route.path);
    const params = [...route.path.matchAll(/:([A-Za-z]+)/g)].map((m) => ({
      name: m[1],
      in: 'path',
      required: true,
      schema: { type: 'string', format: 'uuid' },
    }));
    const responses: Record<string, unknown> = {};
    for (const [status, schema] of Object.entries(route.responses)) {
      responses[status] = schema
        ? {
            description: status.startsWith('2') ? 'OK' : 'Error',
            content: { 'application/json': { schema: schemaOf(schema, 'output') } },
          }
        : { description: 'No content' };
    }
    responses['default'] = {
      description: 'Error (BE-X-04)',
      content: { 'application/json': { schema: schemaOf(ErrorResponse, 'output') } },
    };
    (paths[path] ??= {})[route.method] = {
      summary: route.summary,
      description: `${route.requirements.join(', ')}. Auth: ${AUTH_DESCRIPTION[route.auth]}`,
      tags: [route.tag],
      ...(route.auth === 'public' || route.auth === 'device'
        ? { security: [] }
        : { security: [{ bearer: [] }] }),
      parameters: [...params, ...queryParameters(route.query)],
      ...(route.body
        ? {
            requestBody: {
              required: true,
              content: { 'application/json': { schema: schemaOf(route.body, 'input') } },
            },
          }
        : {}),
      responses,
    };
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'TutorIA API',
      version: '1',
      description: 'Generated from packages/contracts (specs/backend.md BE-X-01).',
    },
    servers: [{ url: '/v1' }],
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    },
    security: [{ bearer: [] }],
    paths,
  };
}
