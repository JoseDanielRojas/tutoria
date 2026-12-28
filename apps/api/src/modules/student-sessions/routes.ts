import {
  StudentRefreshRequest,
  StudentSessionRequest,
  StudentSessionResponse,
} from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { parseJson } from '../../lib/validate.ts';
import { refreshStudentSession, startStudentSession } from './service.ts';

/**
 * Student sessions [BE-AUTH-05, BE-AUTH-06]. No bearer token: the device secret or the refresh
 * token authenticates. Rate-limited per client IP; PIN guessing is bounded by the lockout.
 */
export function studentSessionRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();

  r.post('/student-sessions', rateLimit(api.rateLimiter), async (c) => {
    const body = await parseJson(c, StudentSessionRequest);
    return c.json(StudentSessionResponse.parse(await startStudentSession(api, body)), 201);
  });

  r.post('/student-sessions/refresh', rateLimit(api.rateLimiter), async (c) => {
    const body = await parseJson(c, StudentRefreshRequest);
    return c.json(StudentSessionResponse.parse(await refreshStudentSession(api, body)));
  });

  return r;
}
