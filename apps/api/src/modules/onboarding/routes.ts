import { OnboardingRequest, OnboardingResponse } from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, requireNewGuardian } from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { idempotency } from '../../lib/idempotency.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { consentEvidence } from '../../lib/request-meta.ts';
import { parseJson } from '../../lib/validate.ts';
import { onboard } from './service.ts';

export function onboardingRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  r.post(
    '/onboarding',
    authenticate(api.auth),
    rateLimit(api.rateLimiter),
    idempotency(api.idempotency),
    async (c) => {
      const auth = requireNewGuardian(c);
      const body = await parseJson(c, OnboardingRequest);
      const me = await onboard(api, auth, body, consentEvidence(c));
      return c.json(OnboardingResponse.parse(me), 201);
    },
  );
  return r;
}
