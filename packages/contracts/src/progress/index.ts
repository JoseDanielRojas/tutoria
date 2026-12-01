// Progress, mastery and guardian conversation views (specs/backend.md §4 Progress, §8 BE-ENG-01..05,
// BE-SAF-05, DB-22, DB-33). Contract change: reviewed by both developers (CLAUDE.md).
import { z } from 'zod';
import { MasteryStatus } from '../assessments/index.ts';
import { Id, IsoDate, IsoDateTime } from '../m1/common.ts';

/** Coverage per subject (DB-22 `subject_coverage`). */
export const SubjectProgress = z.object({
  subjectId: Id,
  subjectCode: z.string(),
  subjectName: z.string(),
  objectivesTotal: z.number().int(),
  objectivesSeen: z.number().int(),
  objectivesAssessed: z.number().int(),
  objectivesMastered: z.number().int(),
  objectivesToReinforce: z.number().int(),
});
export type SubjectProgress = z.infer<typeof SubjectProgress>;

/** `GET /v1/students/:id/progress`: coverage per subject, streak, weekly minutes. */
export const ProgressResponse = z.object({
  studentId: Id,
  subjects: z.array(SubjectProgress),
  /** Consecutive local days (family timezone) with study activity, ending today or yesterday. */
  streakDays: z.number().int().min(0),
  /** Monday of the current week in the family timezone. */
  weekStart: IsoDate,
  weeklyMinutes: z.number().int().min(0),
  weeklyGoalMinutes: z.number().int().nullable(),
});
export type ProgressResponse = z.infer<typeof ProgressResponse>;

export const ObjectiveMastery = z.object({
  objectiveId: Id,
  title: z.string(),
  topicId: Id,
  topicTitle: z.string(),
  subjectId: Id,
  status: MasteryStatus,
  /** 0-100 (BE-ENG-01). */
  score: z.number().min(0).max(100),
  seenInSession: z.boolean(),
  assessed: z.boolean(),
  evidenceCount: z.number().int(),
  lastPracticedAt: IsoDateTime.nullable(),
  masteredAt: IsoDateTime.nullable(),
  /** FSRS next review (BE-ENG-03). */
  nextReviewAt: IsoDateTime.nullable(),
});
export type ObjectiveMastery = z.infer<typeof ObjectiveMastery>;

/** `GET /v1/students/:id/mastery?subjectId`. */
export const MasteryQuery = z.object({ subjectId: Id.optional() }).strict();
export const MasteryResponse = z.object({
  studentId: Id,
  objectives: z.array(ObjectiveMastery),
});
export type MasteryResponse = z.infer<typeof MasteryResponse>;

export const MasteryEventSource = z.enum([
  'session_check',
  'practice',
  'mock_exam',
  'decay',
  'manual',
]);

/** One `mastery_events` row (BE-ENG-04), for the "avance" chart. */
export const MasteryHistoryPoint = z.object({
  objectiveId: Id,
  at: IsoDateTime,
  source: MasteryEventSource,
  scoreBefore: z.number(),
  scoreAfter: z.number(),
  statusAfter: MasteryStatus,
});
export type MasteryHistoryPoint = z.infer<typeof MasteryHistoryPoint>;

/** `GET /v1/students/:id/mastery-history?objectiveId` (oldest first, at most 500 points). */
export const MasteryHistoryQuery = z.object({ objectiveId: Id.optional() }).strict();
export const MasteryHistoryResponse = z.object({
  studentId: Id,
  objectiveId: Id.nullable(),
  events: z.array(MasteryHistoryPoint),
});
export type MasteryHistoryResponse = z.infer<typeof MasteryHistoryResponse>;

/** `GET /v1/students/:id/alerts` (guardian). */
export const AlertsResponse = z.object({
  studentId: Id,
  /** Topics with a pillar to reinforce or a low average score after evidence. */
  weakTopics: z.array(
    z.object({
      topicId: Id,
      title: z.string(),
      subjectId: Id,
      averageScore: z.number(),
      objectivesToReinforce: z.number().int(),
    }),
  ),
  pillarsToReinforce: z.array(
    z.object({
      objectiveId: Id,
      title: z.string(),
      topicId: Id,
      topicTitle: z.string(),
      score: z.number(),
    }),
  ),
  /** Exams in the next 14 days whose evaluated topics are not mastered yet. */
  upcomingExams: z.array(
    z.object({
      eventId: Id,
      title: z.string(),
      startsAt: IsoDateTime,
      subjectId: Id.nullable(),
      averageScore: z.number(),
      topics: z.array(
        z.object({
          topicId: Id,
          title: z.string(),
          averageScore: z.number(),
          mastered: z.boolean(),
        }),
      ),
    }),
  ),
});
export type AlertsResponse = z.infer<typeof AlertsResponse>;

/** DB `session_status`. */
export const SessionStatus = z.enum(['active', 'paused', 'completed', 'abandoned']);

/** `GET /v1/students/:id/conversations?limit&before` (guardian, audit logged, BE-SAF-05). */
export const ConversationListQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).optional(),
    /** Only sessions started before this instant (paging). */
    before: IsoDateTime.optional(),
  })
  .strict();
export type ConversationListQuery = z.infer<typeof ConversationListQuery>;

export const ConversationSummary = z.object({
  sessionId: Id,
  topicId: Id,
  topicTitle: z.string(),
  subjectId: Id,
  status: SessionStatus,
  startedAt: IsoDateTime,
  lastActivityAt: IsoDateTime,
  endedAt: IsoDateTime.nullable(),
  /** Session summary (BE-AI-05), null until summarized. */
  summary: z.string().nullable(),
  messageCount: z.number().int(),
});
export type ConversationSummary = z.infer<typeof ConversationSummary>;

export const ConversationList = z.object({
  studentId: Id,
  conversations: z.array(ConversationSummary),
});
export type ConversationList = z.infer<typeof ConversationList>;

/**
 * One message as the guardian reads it. Never contains `llm_content` (raw model blocks, DB-15);
 * `uiComponents` are the sanitized components the student saw (no answer keys, BE-TUT-05).
 */
export const TranscriptMessage = z.object({
  id: Id,
  seq: z.number().int(),
  role: z.enum(['student', 'tutor', 'system_event']),
  content: z.string(),
  input: z.unknown().nullable(),
  uiComponents: z.array(z.unknown()),
  createdAt: IsoDateTime,
});
export type TranscriptMessage = z.infer<typeof TranscriptMessage>;

/** `GET /v1/sessions/:id/transcript` (guardian, audit logged). */
export const Transcript = z.object({
  sessionId: Id,
  studentId: Id,
  topicId: Id,
  status: SessionStatus,
  startedAt: IsoDateTime,
  endedAt: IsoDateTime.nullable(),
  messages: z.array(TranscriptMessage),
});
export type Transcript = z.infer<typeof Transcript>;
