import { DEVICE_ID_HEADER } from '@tutoria/contracts';
import type { MiddlewareHandler } from 'hono';
import { cors } from 'hono/cors';

/** Request headers the app sends (Expo web): auth, JSON/SSE, idempotency, paired device. */
export const CORS_ALLOW_HEADERS = [
  'Authorization',
  'Content-Type',
  'Accept',
  'Idempotency-Key',
  DEVICE_ID_HEADER,
] as const;

/** Response headers the app reads: `Retry-After` (BE-X-04) and the request id. */
export const CORS_EXPOSE_HEADERS = ['Retry-After', 'X-Request-Id', 'Idempotent-Replayed'] as const;

/**
 * CORS for browser clients [BE-X-11]. Only origins listed in `CORS_ALLOWED_ORIGINS` get
 * `Access-Control-Allow-Origin`; an empty list adds no CORS headers (no cross-origin access).
 * Auth is a bearer header, never cookies, so credentials are not allowed.
 */
export function corsMiddleware(allowedOrigins: readonly string[]): MiddlewareHandler {
  // No allowlist: no CORS handling at all, so preflights fall through to NOT_FOUND.
  if (allowedOrigins.length === 0) return (_c, next) => next();
  const allowed = new Set(allowedOrigins);
  return cors({
    origin: (origin) => (allowed.has(origin) ? origin : null),
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowHeaders: [...CORS_ALLOW_HEADERS],
    exposeHeaders: [...CORS_EXPOSE_HEADERS],
    maxAge: 600,
  });
}
