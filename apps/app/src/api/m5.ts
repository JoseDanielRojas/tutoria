import { SessionState, type CreateSessionRequest } from '@tutoria/contracts';

import { logger, type Logger } from '@/lib/logger';

import type { ApiClient } from './client';
import { createCaller } from './m1';

const id = (value: string) => encodeURIComponent(value);

/**
 * The M5 session endpoints (BE-TUT-01, BE-TUT-03), each response parsed with its #15 schema.
 * The student calls them with the student session. Turns stream through the turn runner
 * (`src/features/session/turn-runner.ts`), not through here.
 */
export function createM5Api(client: ApiClient, log: Logger = logger) {
  const call = createCaller(client, log);

  return {
    /** `POST /v1/sessions`: opens the topic's session, or resumes the open one (M05-R01). */
    createSession: (body: CreateSessionRequest) =>
      call({ method: 'POST', path: '/v1/sessions', auth: 'student', body }, SessionState),

    /** `GET /v1/sessions/:id`: everything needed to rebuild the screen (M05-R18). */
    getSession: (sessionId: string) =>
      call({ method: 'GET', path: `/v1/sessions/${id(sessionId)}`, auth: 'student' }, SessionState),

    /** `POST /v1/sessions/:id/end`: after the summary (M05-R17). */
    endSession: (sessionId: string) =>
      call(
        { method: 'POST', path: `/v1/sessions/${id(sessionId)}/end`, auth: 'student' },
        SessionState,
      ),
  };
}

export type M5Api = ReturnType<typeof createM5Api>;
