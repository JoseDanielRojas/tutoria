import { DeviceList, PairDeviceRequest, PairDeviceResponse } from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, requireGuardian } from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { parseId, parseJson } from '../../lib/validate.ts';
import { listDevices, pairDevice, revokeDevice } from './service.ts';

/**
 * Devices [BE-AUTH-04, BE-AUTH-06]. Guardian only. Pairing is not idempotent-cached on purpose:
 * a replay would hand out the device secret again.
 */
export function deviceRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const guard = [authenticate(api.auth), rateLimit(api.rateLimiter)] as const;

  r.post('/devices', ...guard, async (c) => {
    const auth = requireGuardian(c);
    const body = await parseJson(c, PairDeviceRequest);
    return c.json(PairDeviceResponse.parse(await pairDevice(api, auth, body)), 201);
  });

  r.get('/devices', ...guard, async (c) => {
    const devices = await listDevices(api, requireGuardian(c));
    return c.json(DeviceList.parse({ devices }));
  });

  r.delete('/devices/:id', ...guard, async (c) => {
    await revokeDevice(api, requireGuardian(c), parseId(c.req.param('id')));
    return c.body(null, 204);
  });

  return r;
}
