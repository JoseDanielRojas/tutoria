import { Family, UpdateFamilyRequest } from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, requireGuardian } from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { parseJson } from '../../lib/validate.ts';
import { updateFamily } from './service.ts';

/** Family settings (BE-X-09: timezone, quiet hours). Guardian only. */
export function familyRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  r.patch('/families/me', authenticate(api.auth), rateLimit(api.rateLimiter), async (c) => {
    const auth = requireGuardian(c);
    const body = await parseJson(c, UpdateFamilyRequest);
    return c.json(Family.parse(await updateFamily(api, auth, body)));
  });
  return r;
}
