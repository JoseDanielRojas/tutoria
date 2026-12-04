import {
  SafetyAlert,
  SafetyAlertList,
  SafetyAlertQuery,
  UpdateSafetyAlertRequest,
} from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, requireGuardian } from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { parseId, parseJson, parseQuery } from '../../lib/validate.ts';
import { listSafetyAlerts, reviewSafetyAlert } from './service.ts';

/** Safety alerts for guardians (specs/backend.md §10, BE-SAF-06). */
export function safetyRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const guard = [authenticate(api.auth), rateLimit(api.rateLimiter)] as const;

  r.get('/safety-alerts', ...guard, async (c) => {
    const auth = requireGuardian(c);
    const alerts = await listSafetyAlerts(api, auth, parseQuery(c, SafetyAlertQuery));
    return c.json(SafetyAlertList.parse({ alerts }));
  });

  r.patch('/safety-alerts/:id', ...guard, async (c) => {
    const auth = requireGuardian(c);
    const id = parseId(c.req.param('id'));
    await parseJson(c, UpdateSafetyAlertRequest);
    return c.json(SafetyAlert.parse(await reviewSafetyAlert(api, auth, id)));
  });

  return r;
}
