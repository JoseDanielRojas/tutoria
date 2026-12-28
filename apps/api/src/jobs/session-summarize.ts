// Job `session.summarize` (specs/backend.md §14, BE-AI-05): ≤ 80-word summary of an ended
// session, stored in tutoring_sessions.summary and loaded at the start of the next session.
// Idempotent (keyed per session): a session that already has a summary is skipped. Student
// messages with a safety alert (incl. personal data, BE-SAF-03) are left out of the transcript.
import { summarizeSession, type AiClient } from '@tutoria/ai';
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import { z } from 'zod';
import type { Logger } from '../lib/logger.ts';

export const SessionSummarizePayload = z
  .object({ familyId: z.guid(), sessionId: z.guid() })
  .strict();
export type SessionSummarizePayload = z.infer<typeof SessionSummarizePayload>;

export interface SessionSummarizeDeps {
  db: Db;
  ai: AiClient;
  logger: Logger;
}

export type SummarizeOutcome = 'summarized' | 'already_summarized' | 'not_found' | 'empty';

export async function handleSessionSummarize(
  deps: SessionSummarizeDeps,
  raw: unknown,
): Promise<SummarizeOutcome> {
  const job = SessionSummarizePayload.parse(raw);
  const scope = { actor: 'worker', familyId: job.familyId, reason: 'session.summarize' } as const;
  const loaded = await withServiceRole(deps.db, scope, async (tx, s) => {
    const familyId = s.familyId ?? '';
    const session = await tx
      .selectFrom('tutoring_sessions')
      .select(['id', 'student_id', 'summary'])
      .where('id', '=', job.sessionId)
      .where('family_id', '=', familyId)
      .executeTakeFirst();
    if (!session) return null;
    const messages = await tx
      .selectFrom('session_messages as m')
      .select(['m.role', 'm.content'])
      .where('m.session_id', '=', job.sessionId)
      .where('m.family_id', '=', familyId)
      .where('m.role', 'in', ['student', 'tutor'])
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom('safety_alerts as a')
              .select('a.id')
              .whereRef('a.message_id', '=', 'm.id')
              .where('a.family_id', '=', familyId),
          ),
        ),
      )
      .orderBy('m.seq')
      .execute();
    return { session, messages };
  });
  if (!loaded) return 'not_found';
  const ids = { sessionId: job.sessionId, familyId: job.familyId };
  if (loaded.session.summary !== null) return 'already_summarized';
  const transcript = loaded.messages
    .filter((m) => m.content.trim() !== '')
    .map((m) => ({
      role: m.role === 'student' ? ('student' as const) : ('tutor' as const),
      text: m.content,
    }));
  if (transcript.length === 0) return 'empty';

  // The session already ran: let its summary finish over budget (BE-AI-04).
  const summary = await summarizeSession(deps.ai, {
    familyId: job.familyId,
    studentId: loaded.session.student_id,
    budget: 'in_progress_session',
    transcript,
  });
  await withServiceRole(deps.db, scope, (tx, s) =>
    tx
      .updateTable('tutoring_sessions')
      .set({ summary })
      .where('id', '=', job.sessionId)
      .where('family_id', '=', s.familyId ?? '')
      .where('summary', 'is', null)
      .execute(),
  );
  deps.logger.info(ids, 'session summarized');
  return 'summarized';
}
