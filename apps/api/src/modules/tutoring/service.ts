// Tutoring sessions (specs/backend.md §4 Tutoring, BE-TUT-03, BE-TUT-04): create or resume,
// read the resumable state, end. Turns are in ./turn.ts.
import type { CreateSessionRequest, SessionState } from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import { createSessionState, toSessionPillarRow } from '@tutoria/engine';
import type { ApiDeps } from '../../deps.ts';
import type { GuardianAuth, StudentAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { PG, pgErrorCode } from '../../lib/pg-errors.ts';
import { requireStudentConsents } from '../consents/service.ts';
import { auditConversationRead } from './privileged/audit.ts';
import {
  findOpenSession,
  findSession,
  loadSettings,
  loadStudent,
  loadTopic,
  sessionState,
  type Tx,
} from './repo.ts';
import { assertBudgetForNewSession, enqueueSummary } from './turn.ts';

export type SessionCaller = GuardianAuth | StudentAuth;

export interface CreatedSession {
  state: SessionState;
  /** False when an active or paused session was resumed (BE-TUT-04). */
  created: boolean;
}

async function resumeOpen(tx: Tx, api: ApiDeps, studentId: string, topicId: string) {
  const open = await findOpenSession(tx, studentId, topicId);
  if (!open) return null;
  if (open.status === 'paused') {
    await tx
      .updateTable('tutoring_sessions')
      .set({ status: 'active', last_activity_at: api.now() })
      .where('id', '=', open.id)
      .execute();
    open.status = 'active';
  }
  return sessionState(tx, open);
}

/**
 * `POST /v1/sessions` [BE-TUT-04]: resumes the active (or paused) session of the student and
 * topic, else creates one with the engine state and its pillars. A guardian may open one for
 * preview; only the student can take turns.
 */
export async function createOrResumeSession(
  api: ApiDeps,
  auth: SessionCaller,
  body: CreateSessionRequest,
): Promise<CreatedSession> {
  if (auth.kind === 'student' && body.studentId !== auth.studentId) throw new AppError('NOT_FOUND');
  const familyId = auth.familyId;
  const create = () =>
    withUserContext(api.db, auth.claims, async (tx): Promise<CreatedSession> => {
      const topic = await loadTopic(tx, body.topicId);
      if (!topic || topic.studentId !== body.studentId) throw new AppError('NOT_FOUND');
      const resumed = await resumeOpen(tx, api, body.studentId, body.topicId);
      if (resumed) return { state: resumed, created: false };
      if (topic.objectives.length === 0) {
        throw new AppError('CONFLICT', undefined, 'Topic has no learning objectives', {
          reason: 'topic_without_objectives',
        });
      }
      await assertBudgetForNewSession(api, familyId);
      const [student, settings] = await Promise.all([
        loadStudent(tx, body.studentId),
        loadSettings(tx),
      ]);
      if (!student) throw new AppError('NOT_FOUND');
      const now = api.now();
      const state = createSessionState({
        topicId: topic.id,
        objectiveIds: topic.objectives.map((o) => o.id),
        startedAt: now.toISOString(),
        sessionMinutes: settings.sessionMinutes[student.level],
      });
      const { id } = await tx
        .insertInto('tutoring_sessions')
        .values({
          family_id: familyId,
          student_id: body.studentId,
          topic_id: topic.id,
          status: 'active',
          engine_state: JSON.stringify(state),
          started_at: now,
          last_activity_at: now,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await tx
        .insertInto('session_pillars')
        .values(
          state.pillars.map((p) => ({
            ...toSessionPillarRow(p),
            session_id: id,
            family_id: familyId,
          })),
        )
        .execute();
      const session = await findSession(tx, id);
      if (!session) throw new AppError('INTERNAL');
      return { state: await sessionState(tx, session), created: true };
    });

  await requireStudentConsents(api, familyId, body.studentId, ['minor_profile', 'ai_processing']);
  try {
    return await create();
  } catch (err) {
    // Two devices raced: the unique index (one open session per student+topic) kept one.
    if (pgErrorCode(err) !== PG.uniqueViolation) throw err;
    return create();
  }
}

/** `GET /v1/sessions/:id` [BE-TUT-03]: everything needed to resume, without server-only data. */
export async function getSessionState(
  api: ApiDeps,
  auth: SessionCaller,
  id: string,
): Promise<SessionState> {
  const state = await withUserContext(api.db, auth.claims, async (tx) => {
    const session = await findSession(tx, id);
    if (!session) throw new AppError('NOT_FOUND');
    return sessionState(tx, session);
  });
  if (auth.kind === 'guardian') {
    // BE-SAF-05 / DB-33: guardians reading a conversation is audit logged.
    await auditConversationRead(api.db, {
      familyId: auth.familyId,
      profileId: auth.profileId,
      sessionId: id,
      studentId: state.session.studentId,
    });
  }
  return state;
}

/** `POST /v1/sessions/:id/end`: closes the session and enqueues its summary (BE-AI-05). */
export async function endSession(
  api: ApiDeps,
  auth: StudentAuth,
  id: string,
): Promise<SessionState> {
  const { state, ended } = await withUserContext(api.db, auth.claims, async (tx) => {
    const session = await findSession(tx, id);
    if (!session || session.studentId !== auth.studentId) throw new AppError('NOT_FOUND');
    if (session.status === 'completed' || session.status === 'abandoned') {
      return { state: await sessionState(tx, session), ended: false };
    }
    const now = api.now();
    await tx
      .updateTable('tutoring_sessions')
      .set({ status: 'completed', ended_at: now, last_activity_at: now })
      .where('id', '=', id)
      .execute();
    const updated = await findSession(tx, id);
    if (!updated) throw new AppError('NOT_FOUND');
    return { state: await sessionState(tx, updated), ended: true };
  });
  if (ended) await enqueueSummary(api, auth.familyId, id);
  return state;
}
