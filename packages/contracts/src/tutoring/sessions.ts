// Tutoring sessions (specs/backend.md §4 Tutoring, §6, BE-TUT-03/04).
// Contract change: reviewed by both developers (CLAUDE.md).
import { z } from 'zod';
import { Id, IsoDateTime } from '../m1/common.ts';
import { SessionStatus, TurnInput } from './turns.ts';
import { PillarStatus, PillarStep, UiComponent, UiQuestion } from './ui-components.ts';

/** `POST /v1/sessions` body. Resumes the active session of that student and topic if any. */
export const CreateSessionRequest = z.object({ studentId: Id, topicId: Id }).strict();
export type CreateSessionRequest = z.infer<typeof CreateSessionRequest>;

export const TutoringSession = z.object({
  id: Id,
  studentId: Id,
  topicId: Id,
  status: SessionStatus,
  startedAt: IsoDateTime,
  lastActivityAt: IsoDateTime,
  endedAt: IsoDateTime.nullable(),
});
export type TutoringSession = z.infer<typeof TutoringSession>;

/** One pillar (learning objective) of the session, for the progress zone. */
export const SessionPillar = z.object({
  objectiveId: Id,
  title: z.string(),
  position: z.number().int(),
  status: PillarStatus,
  step: PillarStep,
});
export type SessionPillar = z.infer<typeof SessionPillar>;

export const SessionMessageRole = z.enum(['student', 'tutor', 'system_event']);
export type SessionMessageRole = z.infer<typeof SessionMessageRole>;

/** A persisted message. Tutor messages carry the sanitized components sent with them. */
export const SessionMessage = z.object({
  id: Id,
  seq: z.number().int(),
  role: SessionMessageRole,
  content: z.string(),
  /** Structured input of a student message. */
  input: TurnInput.nullable(),
  uiComponents: z.array(UiComponent),
  createdAt: IsoDateTime,
});
export type SessionMessage = z.infer<typeof SessionMessage>;

/**
 * `GET /v1/sessions/:id`, and the response of `POST /v1/sessions` and `POST …/end`: everything
 * needed to resume on any device (BE-TUT-03).
 */
export const SessionState = z.object({
  session: TutoringSession,
  pillars: z.array(SessionPillar),
  messages: z.array(SessionMessage),
  /** The question waiting for an answer, if any (no answer fields, BE-TUT-05). */
  pendingQuestion: UiQuestion.nullable(),
});
export type SessionState = z.infer<typeof SessionState>;
