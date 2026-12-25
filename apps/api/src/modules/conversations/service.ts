// Guardian conversation views (BE-SAF-05, DB-33, DB-15). A guardian can read every conversation
// of the family's children; each read writes `audit_log` in the same transaction as the read
// (`app.audit_guardian_read`), so no read is served without its audit row. `llm_content` is never
// selected (the `authenticated` role cannot even read it).
import type {
  ConversationList,
  ConversationListQuery,
  Transcript,
  TranscriptMessage,
} from '@tutoria/contracts';
import { withUserContext, type DB } from '@tutoria/db';
import { sql, type Transaction } from 'kysely';
import type { ApiDeps } from '../../deps.ts';
import type { GuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';

type Tx = Transaction<DB>;

const DEFAULT_LIMIT = 20;

async function audit(
  tx: Tx,
  action: 'read.conversations' | 'read.transcript',
  entityType: 'student' | 'tutoring_session',
  entityId: string,
  metadata: Record<string, string>,
): Promise<void> {
  await sql`select app.audit_guardian_read(${action}, ${entityType}, ${entityId}::uuid, ${JSON.stringify(metadata)}::jsonb)`.execute(
    tx,
  );
}

/** `GET /v1/students/:id/conversations` (G): the child's sessions, newest first. */
export async function listConversations(
  api: ApiDeps,
  auth: GuardianAuth,
  studentId: string,
  query: ConversationListQuery,
): Promise<ConversationList> {
  const result = await withUserContext(api.db, auth.claims, async (tx) => {
    const student = await tx
      .selectFrom('students')
      .select('id')
      .where('id', '=', studentId)
      .executeTakeFirst();
    if (!student) throw new AppError('NOT_FOUND');
    let q = tx
      .selectFrom('tutoring_sessions as s')
      .innerJoin('topics as t', 't.id', 's.topic_id')
      .select([
        's.id',
        's.topic_id',
        't.title',
        't.subject_id',
        's.status',
        's.started_at',
        's.last_activity_at',
        's.ended_at',
        's.summary',
        sql<number>`(select count(*)::int from session_messages m where m.session_id = s.id)`.as(
          'message_count',
        ),
      ])
      .where('s.student_id', '=', studentId)
      .orderBy('s.started_at', 'desc')
      .orderBy('s.id', 'desc')
      .limit(query.limit ?? DEFAULT_LIMIT);
    if (query.before !== undefined) q = q.where('s.started_at', '<', new Date(query.before));
    const rows = await q.execute();
    await audit(tx, 'read.conversations', 'student', studentId, { studentId });
    return rows;
  });
  api.logger.info(
    { familyId: auth.familyId, profileId: auth.profileId, studentId, sessions: result.length },
    'guardian read conversations',
  );
  return {
    studentId,
    conversations: result.map((r) => ({
      sessionId: r.id,
      topicId: r.topic_id,
      topicTitle: r.title,
      subjectId: r.subject_id,
      status: r.status,
      startedAt: r.started_at.toISOString(),
      lastActivityAt: r.last_activity_at.toISOString(),
      endedAt: r.ended_at?.toISOString() ?? null,
      summary: r.summary,
      messageCount: r.message_count,
    })),
  };
}

/** `GET /v1/sessions/:id/transcript` (G): every message, without `llm_content`. */
export async function getTranscript(
  api: ApiDeps,
  auth: GuardianAuth,
  sessionId: string,
): Promise<Transcript> {
  const { session, messages } = await withUserContext(api.db, auth.claims, async (tx) => {
    const session = await tx
      .selectFrom('tutoring_sessions')
      .select(['id', 'student_id', 'topic_id', 'status', 'started_at', 'ended_at'])
      .where('id', '=', sessionId)
      .executeTakeFirst();
    if (!session) throw new AppError('NOT_FOUND');
    // Explicit columns: `llm_content` is server-only (DB-15).
    const messages = await tx
      .selectFrom('session_messages')
      .select(['id', 'seq', 'role', 'content', 'input', 'ui_components', 'created_at'])
      .where('session_id', '=', sessionId)
      .orderBy('seq')
      .execute();
    await audit(tx, 'read.transcript', 'tutoring_session', sessionId, {
      studentId: session.student_id,
    });
    return { session, messages };
  });
  api.logger.info(
    {
      familyId: auth.familyId,
      profileId: auth.profileId,
      studentId: session.student_id,
      sessionId,
    },
    'guardian read transcript',
  );
  return {
    sessionId: session.id,
    studentId: session.student_id,
    topicId: session.topic_id,
    status: session.status,
    startedAt: session.started_at.toISOString(),
    endedAt: session.ended_at?.toISOString() ?? null,
    messages: messages.map((m): TranscriptMessage => ({
      id: m.id,
      seq: m.seq,
      role: m.role,
      content: m.content,
      input: m.input ?? null,
      uiComponents: Array.isArray(m.ui_components) ? m.ui_components : [],
      createdAt: m.created_at.toISOString(),
    })),
  };
}
