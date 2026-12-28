import {
  CreateSessionRequest,
  SessionState,
  TurnRequest,
  type TutorEvent,
} from '@tutoria/contracts';
import { Hono, type Context } from 'hono';
import { streamSSE, type SSEStreamingApi } from 'hono/streaming';
import type { ApiDeps } from '../../deps.ts';
import { authenticate, getAuth, requireStudent } from '../../lib/auth/middleware.ts';
import { AppError } from '../../lib/errors.ts';
import { idempotency } from '../../lib/idempotency.ts';
import type { AppEnv } from '../../lib/hono-env.ts';
import { rateLimit } from '../../lib/rate-limit.ts';
import { parseId, parseJson } from '../../lib/validate.ts';
import {
  createOrResumeSession,
  endSession,
  getSessionState,
  type SessionCaller,
} from './service.ts';
import { prepareTurn, runTurn } from './turn.ts';

function requireSessionCaller(c: Context<AppEnv>): SessionCaller {
  const auth = getAuth(c);
  if (auth.kind !== 'guardian' && auth.kind !== 'student') throw new AppError('FORBIDDEN');
  return auth;
}

/** Writes one §6.2 event. A dropped client must not stop the turn from being persisted. */
async function write(stream: SSEStreamingApi, event: TutorEvent): Promise<void> {
  if (stream.aborted || stream.closed) return;
  try {
    await stream.writeSSE({ event: event.event, data: JSON.stringify(event.data) });
  } catch {
    // Client went away: the turn continues and can be resumed with GET /v1/sessions/:id.
  }
}

/** Tutoring sessions (specs/backend.md §4 Tutoring, §6). */
export function tutoringRoutes(api: ApiDeps): Hono<AppEnv> {
  const r = new Hono<AppEnv>();
  const guard = [authenticate(api.auth), rateLimit(api.rateLimiter)] as const;

  r.post('/sessions', ...guard, idempotency(api.idempotency), async (c) => {
    const auth = requireSessionCaller(c);
    const body = await parseJson(c, CreateSessionRequest);
    const { state, created } = await createOrResumeSession(api, auth, body);
    return c.json(SessionState.parse(state), created ? 201 : 200);
  });

  r.get('/sessions/:id', ...guard, async (c) => {
    const auth = requireSessionCaller(c);
    const state = await getSessionState(api, auth, parseId(c.req.param('id')));
    return c.json(SessionState.parse(state));
  });

  // BE-X-07: 20 tutor turns per minute; BE-TUT-02: idempotent by clientTurnId.
  r.post(
    '/sessions/:id/turns',
    authenticate(api.auth),
    rateLimit(api.rateLimiter, 'tutorTurns'),
    async (c) => {
      const auth = requireStudent(c);
      const sessionId = parseId(c.req.param('id'));
      const body = await parseJson(c, TurnRequest);
      const prepared = await prepareTurn(api, auth, sessionId, body);
      c.header('Cache-Control', 'no-store');
      if (prepared.kind === 'replay') {
        c.header('Idempotent-Replayed', 'true');
        return streamSSE(c, async (stream) => {
          for (const event of prepared.events) await write(stream, event);
        });
      }
      return streamSSE(c, (stream) => runTurn(api, prepared.ctx, (event) => write(stream, event)));
    },
  );

  r.post('/sessions/:id/end', ...guard, idempotency(api.idempotency), async (c) => {
    const auth = requireStudent(c);
    const state = await endSession(api, auth, parseId(c.req.param('id')));
    return c.json(SessionState.parse(state));
  });

  return r;
}
