// Tutoring reads and writes under user claims (RLS, withUserContext): guardians see their
// family's sessions, students only their own. Server-only columns (llm_content, turn_events,
// question_keys, grading writes) are in ./privileged.
import { InterestId, type SessionMessage } from '@tutoria/contracts';
import {
  TurnInput,
  UiComponent,
  UiQuestion,
  type SessionPillar,
  type SessionState,
} from '@tutoria/contracts';
import type { DB } from '@tutoria/db';
import { DEFAULT_SESSION_MINUTES, type SchoolLevel } from '@tutoria/engine';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';

export type Tx = Transaction<DB>;

export interface SessionRow {
  id: string;
  familyId: string;
  studentId: string;
  topicId: string;
  status: 'active' | 'paused' | 'completed' | 'abandoned';
  engineState: unknown;
  startedAt: Date;
  lastActivityAt: Date;
  endedAt: Date | null;
}

export async function findSession(tx: Tx, id: string): Promise<SessionRow | null> {
  const r = await tx
    .selectFrom('tutoring_sessions')
    .select([
      'id',
      'family_id',
      'student_id',
      'topic_id',
      'status',
      'engine_state',
      'started_at',
      'last_activity_at',
      'ended_at',
    ])
    .where('id', '=', id)
    .executeTakeFirst();
  return r ? toSessionRow(r) : null;
}

export async function findOpenSession(
  tx: Tx,
  studentId: string,
  topicId: string,
): Promise<SessionRow | null> {
  const r = await tx
    .selectFrom('tutoring_sessions')
    .select([
      'id',
      'family_id',
      'student_id',
      'topic_id',
      'status',
      'engine_state',
      'started_at',
      'last_activity_at',
      'ended_at',
    ])
    .where('student_id', '=', studentId)
    .where('topic_id', '=', topicId)
    .where('status', 'in', ['active', 'paused'])
    .executeTakeFirst();
  return r ? toSessionRow(r) : null;
}

function toSessionRow(r: {
  id: string;
  family_id: string;
  student_id: string;
  topic_id: string;
  status: SessionRow['status'];
  engine_state: unknown;
  started_at: Date;
  last_activity_at: Date;
  ended_at: Date | null;
}): SessionRow {
  return {
    id: r.id,
    familyId: r.family_id,
    studentId: r.student_id,
    topicId: r.topic_id,
    status: r.status,
    engineState: r.engine_state,
    startedAt: r.started_at,
    lastActivityAt: r.last_activity_at,
    endedAt: r.ended_at,
  };
}

export interface TopicContext {
  id: string;
  studentId: string;
  title: string;
  subjectId: string;
  subjectName: string;
  objectives: Array<{ id: string; title: string; position: number }>;
}

export async function loadTopic(tx: Tx, topicId: string): Promise<TopicContext | null> {
  const topic = await tx
    .selectFrom('topics')
    .innerJoin('subjects', 'subjects.id', 'topics.subject_id')
    .select([
      'topics.id',
      'topics.student_id',
      'topics.title',
      'topics.subject_id',
      'subjects.name_es',
    ])
    .where('topics.id', '=', topicId)
    .executeTakeFirst();
  if (!topic) return null;
  const objectives = await tx
    .selectFrom('learning_objectives')
    .select(['id', 'title', 'position'])
    .where('topic_id', '=', topicId)
    .orderBy('position')
    .orderBy('created_at')
    .orderBy('id')
    .execute();
  return {
    id: topic.id,
    studentId: topic.student_id,
    title: topic.title,
    subjectId: topic.subject_id,
    subjectName: topic.name_es,
    objectives,
  };
}

export interface StudentProfile {
  id: string;
  displayName: string;
  grade: number;
  level: SchoolLevel;
  /** Known interest ids (DB-18); the prompt gets their i18n labels. */
  interests: InterestId[];
  /** Guardian-typed extra interest (M01-R05): prompt wording only, never logged. */
  interestOther: string | null;
  preferences: string[];
  familyLocale: string;
  familyTimezone: string;
}

const PREFERENCE_FLAGS = ['moreExamples', 'moreVisual', 'shortSessions'] as const;

export async function loadStudent(tx: Tx, studentId: string): Promise<StudentProfile | null> {
  const r = await tx
    .selectFrom('students')
    .innerJoin('families', 'families.id', 'students.family_id')
    .select([
      'students.id',
      'students.display_name',
      'students.grade',
      'students.level',
      'students.interests',
      'students.interest_other',
      'students.preferences',
      'families.locale',
      'families.timezone',
    ])
    .where('students.id', '=', studentId)
    .executeTakeFirst();
  if (!r) return null;
  const prefs =
    r.preferences !== null && typeof r.preferences === 'object' && !Array.isArray(r.preferences)
      ? (r.preferences as Record<string, unknown>)
      : {};
  return {
    id: r.id,
    displayName: r.display_name,
    grade: r.grade,
    level: r.level,
    interests: r.interests.flatMap((i) => InterestId.safeParse(i).data ?? []),
    interestOther: r.interest_other,
    preferences: PREFERENCE_FLAGS.filter((k) => prefs[k] === true),
    familyLocale: r.locale,
    familyTimezone: r.timezone,
  };
}

/** Last summaries of the student's previous sessions, most recent first (BE-AI-05). */
export async function previousSummaries(
  tx: Tx,
  studentId: string,
  excludeSessionId: string,
): Promise<string[]> {
  const rows = await tx
    .selectFrom('tutoring_sessions')
    .select('summary')
    .where('student_id', '=', studentId)
    .where('id', '<>', excludeSessionId)
    .where('summary', 'is not', null)
    .orderBy('started_at', 'desc')
    .limit(3)
    .execute();
  return rows.flatMap((r) => (r.summary === null ? [] : [r.summary]));
}

export async function openMisconceptions(tx: Tx, studentId: string): Promise<string[]> {
  const rows = await tx
    .selectFrom('misconceptions')
    .select('description')
    .where('student_id', '=', studentId)
    .where('resolved_at', 'is', null)
    .orderBy('last_seen_at', 'desc')
    .limit(5)
    .execute();
  return rows.map((r) => r.description);
}

export interface MaterialRow {
  page: number | null;
  materialPageId: string | null;
  text: string;
}

/**
 * Material chunks tagged with the objective (§6.5 step 4: top 4 with page numbers). Always
 * filtered by student (specs/database.md §5). Ranking by embedding similarity needs a query
 * embedding (Voyage): until then, objective tag + page order.
 */
export async function materialsFor(
  tx: Tx,
  studentId: string,
  objectiveId: string,
): Promise<MaterialRow[]> {
  const rows = await tx
    .selectFrom('material_chunks as c')
    .leftJoin('material_pages as p', (j) =>
      j.onRef('p.material_id', '=', 'c.material_id').onRef('p.page_number', '=', 'c.page_number'),
    )
    .select(['c.page_number', 'p.id as page_id', 'c.content'])
    .where('c.student_id', '=', studentId)
    .where(sql<boolean>`c.objective_ids @> array[${objectiveId}]::uuid[]`)
    .orderBy('c.material_id')
    .orderBy('c.page_number')
    .limit(4)
    .execute();
  return rows.map((r) => ({ page: r.page_number, materialPageId: r.page_id, text: r.content }));
}

export interface TutorSettings {
  maxApproachesPerPillar: number | undefined;
  sessionMinutes: Record<SchoolLevel, number>;
  mastery: Record<string, unknown>;
}

const TutorSettingsValue = z.object({
  maxApproachesPerPillar: z.number().int().min(1).max(4).optional(),
  sessionMinutes: z
    .object({
      primary: z.number().positive(),
      secondary: z.number().positive(),
      advanced: z.number().positive(),
    })
    .partial()
    .optional(),
});

export async function loadSettings(tx: Tx): Promise<TutorSettings> {
  const rows = await tx
    .selectFrom('app_settings')
    .select(['key', 'value'])
    .where('key', 'in', ['tutor', 'mastery'])
    .execute();
  const tutor = TutorSettingsValue.safeParse(rows.find((r) => r.key === 'tutor')?.value);
  const masteryRaw = rows.find((r) => r.key === 'mastery')?.value;
  return {
    maxApproachesPerPillar: tutor.success ? tutor.data.maxApproachesPerPillar : undefined,
    sessionMinutes: {
      ...DEFAULT_SESSION_MINUTES,
      ...(tutor.success ? tutor.data.sessionMinutes : {}),
    },
    mastery:
      masteryRaw !== null && typeof masteryRaw === 'object' && !Array.isArray(masteryRaw)
        ? masteryRaw
        : {},
  };
}

// ---- messages -------------------------------------------------------------------------------

/** Client columns only: `llm_content` and `turn_events` are server-only (DB-15). */
const MESSAGE_COLUMNS = [
  'id',
  'seq',
  'role',
  'client_turn_id',
  'content',
  'input',
  'ui_components',
  'created_at',
] as const;

export interface MessageRow {
  id: string;
  seq: number;
  role: 'student' | 'tutor' | 'system_event';
  clientTurnId: string | null;
  content: string;
  input: unknown;
  uiComponents: unknown;
  createdAt: Date;
}

const toMessageRow = (r: {
  id: string;
  seq: number;
  role: MessageRow['role'];
  client_turn_id: string | null;
  content: string;
  input: unknown;
  ui_components: unknown;
  created_at: Date;
}): MessageRow => ({
  id: r.id,
  seq: r.seq,
  role: r.role,
  clientTurnId: r.client_turn_id,
  content: r.content,
  input: r.input,
  uiComponents: r.ui_components,
  createdAt: r.created_at,
});

export async function listMessages(tx: Tx, sessionId: string): Promise<MessageRow[]> {
  const rows = await tx
    .selectFrom('session_messages')
    .select(MESSAGE_COLUMNS)
    .where('session_id', '=', sessionId)
    .orderBy('seq')
    .execute();
  return rows.map(toMessageRow);
}

export async function findMessageByClientTurn(
  tx: Tx,
  sessionId: string,
  clientTurnId: string,
): Promise<MessageRow | null> {
  const r = await tx
    .selectFrom('session_messages')
    .select(MESSAGE_COLUMNS)
    .where('session_id', '=', sessionId)
    .where('client_turn_id', '=', clientTurnId)
    .executeTakeFirst();
  return r ? toMessageRow(r) : null;
}

export async function lastMessage(tx: Tx, sessionId: string): Promise<MessageRow | null> {
  const r = await tx
    .selectFrom('session_messages')
    .select(MESSAGE_COLUMNS)
    .where('session_id', '=', sessionId)
    .orderBy('seq', 'desc')
    .limit(1)
    .executeTakeFirst();
  return r ? toMessageRow(r) : null;
}

export async function hasTutorMessage(tx: Tx, sessionId: string): Promise<boolean> {
  const r = await tx
    .selectFrom('session_messages')
    .select('id')
    .where('session_id', '=', sessionId)
    .where('role', '=', 'tutor')
    .limit(1)
    .executeTakeFirst();
  return r !== undefined;
}

/** Inserts the student message of a turn (next seq). Unique clientTurnId per session. */
export async function insertStudentMessage(
  tx: Tx,
  args: {
    familyId: string;
    sessionId: string;
    clientTurnId: string;
    content: string;
    input: TurnInput;
    at: Date;
  },
): Promise<{ id: string; seq: number }> {
  const next = await tx
    .selectFrom('session_messages')
    .select(sql<number>`coalesce(max(seq), 0) + 1`.as('seq'))
    .where('session_id', '=', args.sessionId)
    .executeTakeFirstOrThrow();
  return tx
    .insertInto('session_messages')
    .values({
      family_id: args.familyId,
      session_id: args.sessionId,
      seq: next.seq,
      role: 'student',
      client_turn_id: args.clientTurnId,
      content: args.content,
      input: JSON.stringify(args.input),
      created_at: args.at,
    })
    .returning(['id', 'seq'])
    .executeTakeFirstOrThrow();
}

/**
 * Removes the student message of a turn that failed (or crashed) before commit, and the answer
 * it graded: answers of a session are only written by turns, and this turn was the last one.
 */
export async function deleteFailedTurn(
  tx: Tx,
  args: { messageId: string; sessionId: string; since: Date },
): Promise<void> {
  await tx
    .deleteFrom('answers')
    .where('session_id', '=', args.sessionId)
    .where('answered_at', '>=', args.since)
    .execute();
  await tx.deleteFrom('session_messages').where('id', '=', args.messageId).execute();
}

function componentsOf(value: unknown): UiComponent[] {
  const parsed = z.array(UiComponent).safeParse(value);
  return parsed.success ? parsed.data : [];
}

/**
 * The question waiting for an answer: the most recent question component of the session, if it
 * has no answer yet. A newer question supersedes an older unanswered one.
 */
export async function pendingQuestion(
  tx: Tx,
  sessionId: string,
  messages?: readonly MessageRow[],
): Promise<UiQuestion | null> {
  let rows: readonly MessageRow[];
  if (messages) {
    rows = messages;
  } else {
    const fetched = await tx
      .selectFrom('session_messages')
      .select(MESSAGE_COLUMNS)
      .where('session_id', '=', sessionId)
      .where('role', '=', 'tutor')
      .orderBy('seq', 'desc')
      .limit(20)
      .execute();
    rows = fetched.map(toMessageRow);
  }
  const tutorMessages = rows.filter((m) => m.role === 'tutor').sort((a, b) => b.seq - a.seq);
  for (const m of tutorMessages) {
    const question = componentsOf(m.uiComponents).findLast((c) => c.kind === 'question');
    if (!question) continue;
    const answered = await tx
      .selectFrom('answers')
      .select('id')
      .where('session_id', '=', sessionId)
      .where('question_id', '=', question.questionId)
      .limit(1)
      .executeTakeFirst();
    return answered ? null : UiQuestion.parse(question);
  }
  return null;
}

// ---- resumable state (GET /v1/sessions/:id) -------------------------------------------------

export async function loadPillars(tx: Tx, sessionId: string): Promise<SessionPillar[]> {
  const rows = await tx
    .selectFrom('session_pillars as sp')
    .innerJoin('learning_objectives as lo', 'lo.id', 'sp.objective_id')
    .select(['sp.objective_id', 'lo.title', 'sp.position', 'sp.status', 'sp.current_step'])
    .where('sp.session_id', '=', sessionId)
    .orderBy('sp.position')
    .execute();
  const Step = SessionMessageStep;
  return rows.map((r) => ({
    objectiveId: r.objective_id,
    title: r.title,
    position: r.position,
    status: r.status,
    step: Step.safeParse(r.current_step).data ?? 'diagnose',
  }));
}

const SessionMessageStep = z.enum([
  'diagnose',
  'explain',
  'verify',
  'reexplain',
  'guided_practice',
  'independent_practice',
  'done',
]);

export async function sessionState(tx: Tx, session: SessionRow): Promise<SessionState> {
  const messages = await listMessages(tx, session.id);
  return {
    session: {
      id: session.id,
      studentId: session.studentId,
      topicId: session.topicId,
      status: session.status,
      startedAt: session.startedAt.toISOString(),
      lastActivityAt: session.lastActivityAt.toISOString(),
      endedAt: session.endedAt?.toISOString() ?? null,
    },
    pillars: await loadPillars(tx, session.id),
    messages: messages.map((m): SessionMessage => ({
      id: m.id,
      seq: m.seq,
      role: m.role,
      content: m.content,
      input: m.input === null ? null : (TurnInput.safeParse(m.input).data ?? null),
      uiComponents: componentsOf(m.uiComponents),
      createdAt: m.createdAt.toISOString(),
    })),
    pendingQuestion: await pendingQuestion(tx, session.id, messages),
  };
}
