import { SchoolSearchQuery, SchoolSearchResponse } from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, requireGuardian } from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { searchSchools } from './service.ts';

/** School catalog search [BE-AUTH-13]. Guardian only (the add-student form, M01-R05). */
export function schoolRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  r.get('/schools', authenticate(api.auth), rateLimit(api.rateLimiter), async (c) => {
    const auth = requireGuardian(c);
    const { q } = SchoolSearchQuery.parse({ q: c.req.query('q') });
    return c.json(SchoolSearchResponse.parse({ schools: await searchSchools(api, auth, q) }));
  });
  return r;
}
