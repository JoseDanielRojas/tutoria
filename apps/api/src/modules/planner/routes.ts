import {
  ApprovePlanResponse,
  AvailabilityResponse,
  GeneratePlanRequest,
  GeneratePlanResponse,
  PlanQuery,
  PlanResponse,
  PutAvailabilityRequest,
  UpdateStudyTaskRequest,
  UpdateStudyTaskResponse,
} from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, getAuth, requireGuardian } from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { idempotency } from '../../lib/idempotency.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { parseId, parseJson } from '../../lib/validate.ts';
import {
  approvePlan,
  generatePlanFor,
  getAvailability,
  getPlan,
  putAvailability,
  updateStudyTask,
} from './service.ts';

/** Study planner (M8) [BE-PLN-01..06]: availability, weekly plans and tasks. */
export function plannerRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const guard = [authenticate(api.auth), rateLimit(api.rateLimiter)] as const;

  r.get('/students/:id/availability', ...guard, async (c) => {
    const slots = await getAvailability(api, getAuth(c), parseId(c.req.param('id')));
    return c.json(AvailabilityResponse.parse({ slots }));
  });

  r.put('/students/:id/availability', ...guard, async (c) => {
    const auth = requireGuardian(c);
    const id = parseId(c.req.param('id'));
    const { slots } = await parseJson(c, PutAvailabilityRequest);
    return c.json(
      AvailabilityResponse.parse({ slots: await putAvailability(api, auth, id, slots) }),
    );
  });

  r.get('/students/:id/plan', ...guard, async (c) => {
    const id = parseId(c.req.param('id'));
    const { week } = PlanQuery.parse(c.req.query());
    const plan = await getPlan(api, getAuth(c), id, week);
    return c.json(PlanResponse.parse({ plan }));
  });

  r.post('/students/:id/plan/generate', ...guard, idempotency(api.idempotency), async (c) => {
    const auth = requireGuardian(c);
    const id = parseId(c.req.param('id'));
    const { week } = await parseJson(c, GeneratePlanRequest);
    return c.json(GeneratePlanResponse.parse(await generatePlanFor(api, auth, id, week)), 201);
  });

  r.post('/plans/:id/approve', ...guard, async (c) => {
    const plan = await approvePlan(api, requireGuardian(c), parseId(c.req.param('id')));
    return c.json(ApprovePlanResponse.parse({ plan }));
  });

  r.patch('/study-tasks/:id', ...guard, async (c) => {
    const id = parseId(c.req.param('id'));
    const body = await parseJson(c, UpdateStudyTaskRequest);
    const result = await updateStudyTask(api, getAuth(c), id, body);
    return c.json(UpdateStudyTaskResponse.parse(result));
  });

  return r;
}
