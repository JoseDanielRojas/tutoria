import { ConversationList, ConversationListQuery, Transcript } from '@tutoria/contracts';
import { Hono } from 'hono';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, requireGuardian } from '../../lib/auth/middleware.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { parseId } from '../../lib/validate.ts';
import { getTranscript, listConversations } from './service.ts';

/** Guardian conversation views [BE-SAF-05], audit logged [DB-33]. Guardian only. */
export function conversationRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const guard = [authenticate(api.auth), rateLimit(api.rateLimiter)] as const;

  r.get('/students/:id/conversations', ...guard, async (c) => {
    const auth = requireGuardian(c);
    const id = parseId(c.req.param('id'));
    const query = ConversationListQuery.parse(c.req.query());
    return c.json(ConversationList.parse(await listConversations(api, auth, id, query)));
  });

  r.get('/sessions/:id/transcript', ...guard, async (c) => {
    const auth = requireGuardian(c);
    const transcript = await getTranscript(api, auth, parseId(c.req.param('id')));
    return c.json(Transcript.parse(transcript));
  });

  return r;
}
