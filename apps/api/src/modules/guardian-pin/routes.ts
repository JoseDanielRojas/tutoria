import {
  DEVICE_ID_HEADER,
  GuardianPinRequest,
  GuardianPinVerify,
  GuardianPinVerifyResponse,
} from '@tutoria/contracts';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, requireGuardian } from '../../lib/auth/middleware.ts';
import { AppError } from '../../lib/errors.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { parseJson } from '../../lib/validate.ts';
import { setGuardianPin, verifyGuardianPin } from './service.ts';

/** Guardian PIN [BE-AUTH-09, BE-AUTH-10]. */
export function guardianPinRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const guard = [authenticate(api.auth), rateLimit(api.rateLimiter)] as const;

  r.put('/me/pin', ...guard, async (c) => {
    const auth = requireGuardian(c);
    const body = await parseJson(c, GuardianPinRequest);
    await setGuardianPin(api, auth, body);
    return c.body(null, 204);
  });

  r.post('/me/pin/verify', ...guard, async (c) => {
    const auth = requireGuardian(c);
    const deviceId = z.guid().safeParse(c.req.header(DEVICE_ID_HEADER));
    if (!deviceId.success) {
      throw new AppError('VALIDATION', undefined, `${DEVICE_ID_HEADER} header required`, [
        { path: ['headers', DEVICE_ID_HEADER], code: 'invalid' },
      ]);
    }
    const { pin } = await parseJson(c, GuardianPinVerify);
    await verifyGuardianPin(api, auth, deviceId.data, pin);
    return c.json(GuardianPinVerifyResponse.parse({ ok: true }));
  });

  return r;
}
