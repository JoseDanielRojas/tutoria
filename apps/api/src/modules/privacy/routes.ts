import {
  CloseFamilyRequest,
  CloseFamilyResponse,
  DataRequest,
  DataRequestList,
} from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, requireGuardian } from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { idempotency } from '../../lib/idempotency.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { consentEvidence } from '../../lib/request-meta.ts';
import { parseId, parseJson } from '../../lib/validate.ts';
import {
  closeFamily,
  getDataRequest,
  listDataRequests,
  requestStudentDeletion,
  requestStudentExport,
} from './service.ts';

/** Privacy (specs/backend.md §4 Privacy, BE-PRV-01..04, DB-30, DB-35). Guardian only. */
export function privacyRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const guard = [authenticate(api.auth), rateLimit(api.rateLimiter)] as const;

  r.post('/students/:id/export', ...guard, idempotency(api.idempotency), async (c) => {
    const auth = requireGuardian(c);
    const id = parseId(c.req.param('id'));
    const request = await requestStudentExport(api, auth, id, consentEvidence(c).ipAddress);
    return c.json(DataRequest.parse(request), 202);
  });

  r.delete('/students/:id', ...guard, idempotency(api.idempotency), async (c) => {
    const auth = requireGuardian(c);
    const id = parseId(c.req.param('id'));
    const request = await requestStudentDeletion(api, auth, id, consentEvidence(c).ipAddress);
    return c.json(DataRequest.parse(request), 202);
  });

  r.post('/families/me/close', ...guard, idempotency(api.idempotency), async (c) => {
    const auth = requireGuardian(c);
    const body = await parseJson(c, CloseFamilyRequest);
    const result = await closeFamily(api, auth, body, consentEvidence(c).ipAddress);
    return c.json(CloseFamilyResponse.parse(result), 202);
  });

  r.get('/data-requests', ...guard, async (c) => {
    const dataRequests = await listDataRequests(api, requireGuardian(c));
    return c.json(DataRequestList.parse({ dataRequests }));
  });

  r.get('/data-requests/:id', ...guard, async (c) => {
    const request = await getDataRequest(api, requireGuardian(c), parseId(c.req.param('id')));
    return c.json(DataRequest.parse(request));
  });

  return r;
}
