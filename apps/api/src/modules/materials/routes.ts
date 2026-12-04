import {
  ConfirmMaterialRequest,
  ConfirmMaterialResponse,
  CreateMaterialRequest,
  Material,
  MaterialList,
  MaterialListQuery,
} from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, requireGuardianOrStudent } from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { idempotency } from '../../lib/idempotency.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { parseId, parseJson } from '../../lib/validate.ts';
import { confirmMaterial, createMaterial, getMaterial, listStudentMaterials } from './service.ts';

/** Materials [BE-ING-01..05]. Guardian or student (self). */
export function materialRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const guard = [authenticate(api.auth), rateLimit(api.rateLimiter)] as const;

  r.post('/materials', ...guard, idempotency(api.idempotency), async (c) => {
    const auth = requireGuardianOrStudent(c);
    const body = await parseJson(c, CreateMaterialRequest);
    return c.json(Material.parse(await createMaterial(api, auth, body)), 201);
  });

  r.get('/materials/:id', ...guard, async (c) => {
    const auth = requireGuardianOrStudent(c);
    return c.json(Material.parse(await getMaterial(api, auth, parseId(c.req.param('id')))));
  });

  r.get('/students/:id/materials', ...guard, async (c) => {
    const auth = requireGuardianOrStudent(c);
    const query = MaterialListQuery.parse(c.req.query());
    const materials = await listStudentMaterials(api, auth, parseId(c.req.param('id')), query);
    return c.json(MaterialList.parse({ materials }));
  });

  r.post('/materials/:id/confirm', ...guard, idempotency(api.idempotency), async (c) => {
    const auth = requireGuardianOrStudent(c);
    const id = parseId(c.req.param('id'));
    const body = await parseJson(c, ConfirmMaterialRequest);
    return c.json(ConfirmMaterialResponse.parse(await confirmMaterial(api, auth, id, body)));
  });

  return r;
}
