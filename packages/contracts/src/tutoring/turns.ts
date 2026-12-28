// Tutor turn protocol (specs/backend.md §6.1, §6.2): `POST /v1/sessions/:id/turns` request and
// the SSE events of its response. Contract change: reviewed by both developers (CLAUDE.md).
import { z } from 'zod';
import { ErrorCode } from '../errors.ts';
import { Id } from '../m1/common.ts';
import { PillarStatus, PillarStep, UiComponent } from './ui-components.ts';

const MAX_TEXT = 2000;
const ShortText = z.string().min(1).max(MAX_TEXT);
const RefId = z.string().min(1).max(100);

export const HelpAction = z.enum(['didnt_understand', 'hint', 'another_example']);
export type HelpAction = z.infer<typeof HelpAction>;

/** §6.1 `input`, discriminator `kind`. "Repetir en voz alta" is client-side TTS (no turn). */
export const TurnInput = z.discriminatedUnion('kind', [
  /** First turn or resume. */
  z.object({ kind: z.literal('start') }).strict(),
  z
    .object({
      kind: z.literal('text'),
      text: ShortText,
      via: z.enum(['keyboard', 'dictation']),
    })
    .strict(),
  z
    .object({
      kind: z.literal('choice'),
      questionId: Id,
      optionIds: z.array(RefId).min(1).max(20),
      justification: ShortText.optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('fill'),
      questionId: Id,
      blanks: z.array(z.string().max(200)).min(1).max(10),
    })
    .strict(),
  z
    .object({ kind: z.literal('order'), questionId: Id, itemIds: z.array(RefId).min(1).max(20) })
    .strict(),
  z
    .object({
      kind: z.literal('match'),
      questionId: Id,
      pairs: z
        .array(z.tuple([RefId, RefId]))
        .min(1)
        .max(20),
    })
    .strict(),
  /** Math procedure typed step by step. */
  z
    .object({
      kind: z.literal('steps'),
      questionId: Id,
      steps: z.array(z.string().min(1).max(300)).min(1).max(30),
    })
    .strict(),
  /** Handwritten work (upload id from `POST /v1/uploads`). */
  z.object({ kind: z.literal('photo'), questionId: Id.optional(), uploadId: Id }).strict(),
  z.object({ kind: z.literal('help'), action: HelpAction }).strict(),
]);
export type TurnInput = z.infer<typeof TurnInput>;

/** `POST /v1/sessions/:id/turns` body. `clientTurnId` makes the turn idempotent (BE-TUT-02). */
export const TurnRequest = z.object({ clientTurnId: Id, input: TurnInput }).strict();
export type TurnRequest = z.infer<typeof TurnRequest>;

/** DB `session_status`. */
export const SessionStatus = z.enum(['active', 'paused', 'completed', 'abandoned']);
export type SessionStatus = z.infer<typeof SessionStatus>;

/** Why the safety protocol was applied (BE-SAF-02, BE-SAF-03). Never carries the message. */
export const SafetyNoticeKind = z.enum(['wellbeing', 'personal_data']);
export type SafetyNoticeKind = z.infer<typeof SafetyNoticeKind>;

export const TurnAcceptedData = z.object({ turnId: Id, seq: z.number().int() }).strict();
export const GradingResultData = z
  .object({
    questionId: Id,
    correct: z.boolean(),
    score: z.number().min(0).max(1),
    feedback: z.string(),
  })
  .strict();
export const MessageDeltaData = z.object({ text: z.string() }).strict();
export const PillarUpdatedData = z
  .object({ objectiveId: Id, status: PillarStatus, step: PillarStep })
  .strict();
export const SafetyNoticeData = z.object({ kind: SafetyNoticeKind }).strict();
export const TurnCompletedData = z
  .object({ turnId: Id, sessionStatus: SessionStatus, pendingQuestionId: Id.optional() })
  .strict();
export const TurnErrorData = z.object({ code: ErrorCode, retryable: z.boolean() }).strict();

/**
 * One SSE event (§6.2): sent as `event: <event>` + `data: <JSON of data>`.
 * Order in a turn: `turn.accepted`, then `grading.result`?, `pillar.updated`*, `message.delta`*,
 * `ui.component`*, `safety.notice`?, and finally `turn.completed` or `error`.
 */
export const TutorEvent = z.discriminatedUnion('event', [
  z.object({ event: z.literal('turn.accepted'), data: TurnAcceptedData }).strict(),
  z.object({ event: z.literal('grading.result'), data: GradingResultData }).strict(),
  z.object({ event: z.literal('message.delta'), data: MessageDeltaData }).strict(),
  z.object({ event: z.literal('ui.component'), data: UiComponent }).strict(),
  z.object({ event: z.literal('pillar.updated'), data: PillarUpdatedData }).strict(),
  z.object({ event: z.literal('safety.notice'), data: SafetyNoticeData }).strict(),
  z.object({ event: z.literal('turn.completed'), data: TurnCompletedData }).strict(),
  z.object({ event: z.literal('error'), data: TurnErrorData }).strict(),
]);
export type TutorEvent = z.infer<typeof TutorEvent>;
export type TutorEventName = TutorEvent['event'];
