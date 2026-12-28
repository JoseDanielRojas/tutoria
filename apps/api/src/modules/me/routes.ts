import { MeResponse } from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, getAuth } from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { getMe } from './service.ts';

export function meRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  r.get('/me', authenticate(api.auth), rateLimit(api.rateLimiter), async (c) =>
    c.json(MeResponse.parse(await getMe(api, getAuth(c)))),
  );
  return r;
}
