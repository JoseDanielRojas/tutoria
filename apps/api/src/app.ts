import { isAiError } from '@tutoria/ai';
import type { ErrorResponse } from '@tutoria/contracts';
import { Hono, type Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { requestId } from 'hono/request-id';
import { ZodError } from 'zod';
import type { ApiDeps } from './deps.ts';
import { AppError, DEFAULT_HTTP_STATUS } from './lib/errors.ts';
import { corsMiddleware } from './lib/cors.ts';
import type { AppEnv } from './lib/hono-env.ts';
import { safeErrorFields, type Logger } from './lib/logger.ts';
import { trustForwardedFor } from './lib/rate-limit.ts';
import { v1Routes } from './routes.ts';

export type ReadinessCheck = () => Promise<void>;

export interface AppDeps {
  logger: Logger;
  /** Named checks for `GET /readyz` [BE-X-10], e.g. `{ db: pingDb }`. */
  readinessChecks?: Record<string, ReadinessCheck>;
  /** `/v1` module dependencies. Without them only health routes exist (unit tests). */
  api?: ApiDeps;
  /** Read the client IP from `X-Forwarded-For` (`TRUST_X_FORWARDED_FOR`). Default false. */
  trustForwardedFor?: boolean;
  /** Browser origins allowed to call the API (`CORS_ALLOWED_ORIGINS`) [BE-X-11]. Default none. */
  corsAllowedOrigins?: readonly string[];
}

export type { AppEnv };

function errorBody(err: AppError): ErrorResponse {
  return {
    error: {
      code: err.code,
      message: err.message,
      ...(err.details === undefined ? {} : { details: err.details }),
    },
  };
}

function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (isAiError(err)) {
    // AI_BUDGET_EXCEEDED (402) / AI_UNAVAILABLE (503) [BE-X-04, BE-AI-04]; the kind is safe to send.
    return new AppError(err.code, DEFAULT_HTTP_STATUS[err.code], err.code, {
      retryable: err.retryable,
    });
  }
  if (err instanceof ZodError) {
    // Paths and codes only: never echo the input values back or into logs.
    const details = err.issues.map((i) => ({ path: i.path.map(String), code: i.code }));
    return new AppError('VALIDATION', DEFAULT_HTTP_STATUS.VALIDATION, 'Invalid request', details);
  }
  // Malformed JSON from `c.req.json()`. The parser message can quote the body, so drop it.
  if (err instanceof SyntaxError) {
    return new AppError('VALIDATION', DEFAULT_HTTP_STATUS.VALIDATION, 'Malformed request body');
  }
  if (err instanceof HTTPException) {
    if (err.status >= 500) return new AppError('INTERNAL');
    // Client errors keep their status (e.g. 413, 415) with the closest 4xx code.
    const byStatus = {
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      429: 'RATE_LIMITED',
    } as const;
    const code = byStatus[err.status as keyof typeof byStatus] ?? 'VALIDATION';
    return new AppError(code, err.status);
  }
  return new AppError('INTERNAL');
}

/** Builds the Hono app. Pure wiring: no env reads, no I/O at import time (testable). */
export function createApp({
  logger,
  readinessChecks = {},
  api,
  trustForwardedFor: trustXff = false,
  corsAllowedOrigins = [],
}: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use(requestId());
  app.use(trustForwardedFor(trustXff));

  // Access log: method, route pattern, status, duration, request id. No bodies, no query strings.
  app.use(async (c, next) => {
    const start = performance.now();
    await next();
    logger.info(
      {
        requestId: c.get('requestId'),
        method: c.req.method,
        route: c.req.routePath,
        status: c.res.status,
        durationMs: Math.round(performance.now() - start),
      },
      'request',
    );
  });

  // BE-X-11: before every route so preflights, errors and SSE responses carry the headers.
  app.use(corsMiddleware(corsAllowedOrigins));

  // Liveness [BE-X-10].
  app.get('/healthz', (c) => c.json({ status: 'ok' }));

  // Readiness [BE-X-10]: every registered check must pass.
  app.get('/readyz', async (c) => {
    const entries = Object.entries(readinessChecks);
    const results = await Promise.allSettled(entries.map(([, check]) => check()));
    const checks = Object.fromEntries(
      entries.map(([name], i) => [name, results[i]?.status === 'fulfilled' ? 'ok' : 'fail']),
    );
    const ready = results.every((r) => r.status === 'fulfilled');
    if (!ready) {
      logger.warn({ requestId: c.get('requestId'), checks }, 'readiness check failed');
    }
    return c.json({ status: ready ? 'ok' : 'unavailable', checks }, ready ? 200 : 503);
  });

  // `/v1` modules are mounted here as they land (BE-X-01). Unmatched routes fall to notFound.
  const v1 = api ? v1Routes(api) : new Hono<AppEnv>();
  app.route('/v1', v1);

  app.notFound((c) => {
    const err = new AppError('NOT_FOUND', DEFAULT_HTTP_STATUS.NOT_FOUND, 'Route not found');
    return c.json(errorBody(err), err.httpStatus);
  });

  app.onError((err, c: Context<AppEnv>) => {
    const appError = toAppError(err);
    const log = {
      requestId: c.get('requestId'),
      route: c.req.routePath,
      code: appError.code,
      status: appError.httpStatus,
    };
    if (appError.httpStatus >= 500) {
      logger.error({ ...log, ...safeErrorFields(err) }, 'request failed');
    } else {
      logger.info(log, 'request rejected');
    }
    return c.json(errorBody(appError), appError.httpStatus);
  });

  return app;
}
