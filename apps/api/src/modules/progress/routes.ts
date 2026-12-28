import {
  AlertsResponse,
  MasteryHistoryQuery,
  MasteryHistoryResponse,
  MasteryQuery,
  MasteryResponse,
  ProgressResponse,
} from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import {
  authenticate,
  requireGuardianOrStudent,
  requireGuardian,
} from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { parseId } from '../../lib/validate.ts';
import { getAlerts, getMastery, getMasteryHistory, getProgress } from './service.ts';

/** Progress [BE-ENG-01..05, DB-22] (specs/backend.md §4 Progress). */
export function progressRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const guard = [authenticate(api.auth), rateLimit(api.rateLimiter)] as const;

  r.get('/students/:id/progress', ...guard, async (c) => {
    const auth = requireGuardianOrStudent(c);
    const view = await getProgress(api, auth, parseId(c.req.param('id')));
    return c.json(ProgressResponse.parse(view));
  });

  r.get('/students/:id/mastery', ...guard, async (c) => {
    const auth = requireGuardianOrStudent(c);
    const id = parseId(c.req.param('id'));
    const { subjectId } = MasteryQuery.parse(c.req.query());
    return c.json(MasteryResponse.parse(await getMastery(api, auth, id, subjectId)));
  });

  r.get('/students/:id/mastery-history', ...guard, async (c) => {
    const auth = requireGuardianOrStudent(c);
    const id = parseId(c.req.param('id'));
    const { objectiveId } = MasteryHistoryQuery.parse(c.req.query());
    return c.json(
      MasteryHistoryResponse.parse(await getMasteryHistory(api, auth, id, objectiveId)),
    );
  });

  r.get('/students/:id/alerts', ...guard, async (c) => {
    const auth = requireGuardian(c);
    const view = await getAlerts(api, auth, parseId(c.req.param('id')));
    return c.json(AlertsResponse.parse(view));
  });

  return r;
}
