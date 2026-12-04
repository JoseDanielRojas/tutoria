import { CreateUploadRequest, UploadTicket } from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, requireGuardianOrStudent } from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { idempotency } from '../../lib/idempotency.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { parseJson } from '../../lib/validate.ts';
import { createUpload } from './service.ts';

/** Uploads [BE-ING-01]. Guardian or student; 30 uploads/hour per user (BE-X-07). */
export function uploadRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();

  r.post(
    '/uploads',
    authenticate(api.auth),
    rateLimit(api.rateLimiter),
    rateLimit(api.rateLimiter, 'uploads'),
    idempotency(api.idempotency),
    async (c) => {
      const auth = requireGuardianOrStudent(c);
      const body = await parseJson(c, CreateUploadRequest);
      return c.json(UploadTicket.parse(await createUpload(api, auth, body)), 201);
    },
  );

  return r;
}
