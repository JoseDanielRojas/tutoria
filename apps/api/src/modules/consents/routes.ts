import { ConsentList, ConsentRequest, ConsentState, LegalVersions } from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, requireGuardian } from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { idempotency } from '../../lib/idempotency.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { consentEvidence } from '../../lib/request-meta.ts';
import { parseJson } from '../../lib/validate.ts';
import { LEGAL_DOCUMENTS } from './legal.ts';
import { listConsents, recordConsent } from './service.ts';

/** Consents and legal versions [BE-AUTH-08]. */
export function consentRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const guard = [authenticate(api.auth), rateLimit(api.rateLimiter)] as const;

  // Public: shown on the consent step right after sign-up; documents are public anyway.
  r.get('/legal/versions', rateLimit(api.rateLimiter), (c) =>
    c.json(LegalVersions.parse({ documents: LEGAL_DOCUMENTS })),
  );

  r.get('/consents', ...guard, async (c) => {
    const consents = await listConsents(api, requireGuardian(c));
    return c.json(ConsentList.parse({ consents }));
  });

  r.post('/consents', ...guard, idempotency(api.idempotency), async (c) => {
    const auth = requireGuardian(c);
    const body = await parseJson(c, ConsentRequest);
    const state = await recordConsent(api, auth, body, consentEvidence(c));
    return c.json(ConsentState.parse(state), 201);
  });

  return r;
}
