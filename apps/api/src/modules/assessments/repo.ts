// Assessment reads under the caller's claims (withUserContext → RLS). A row another family or a
// sibling owns is simply not found. Grading fields of `answers` are readable (DB-15); the service
// decides when to show them (mock exam results only after submit, BE-GRD-05).
import {
  AnswerInput,
  InterestId,
  type AssessmentMode,
  type AssessmentStatus,
  type QuestionType,
} from '@tutoria/contracts';
import type { DB } from '@tutoria/db';
import type { Difficulty } from '@tutoria/engine';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';

export type Tx = Transaction<DB>;

export interface AssessmentRow {
  id: string;
  family_id: string;
  student_id: string;
  topic_id: string;
  event_id: string | null;
  mode: AssessmentMode;
  status: AssessmentStatus;
  unprepared: boolean;
  time_limit_seconds: number | null;
  score: string | null;
  started_at: Date;
  submitted_at: Date | null;
}

export function findAssessment(tx: Tx, id: string): Promise<AssessmentRow | undefined> {
  return tx
    .selectFrom('assessments')
    .select([
      'id',
      'family_id',
      'student_id',
      'topic_id',
      'event_id',
      'mode',
      'status',
      'unprepared',
      'time_limit_seconds',
      'score',
      'started_at',
      'submitted_at',
    ])
    .where('id', '=', id)
    .executeTakeFirst();
}

const StoredGrading = z
  .object({
    steps: z.array(z.object({ ok: z.boolean(), comment: z.string() })).optional(),
  })
  .loose();

export interface ItemRow {
  position: number;
  questionId: string;
  objectiveId: string;
  type: QuestionType;
  difficulty: number;
  body: unknown;
  response: AnswerInput | null;
  answeredAt: Date | null;
  graded: {
    score: number;
    correct: boolean;
    feedback: string | null;
    steps: { ok: boolean; comment: string }[];
  } | null;
}

/** Items in order, with the student's answer and its grade (if any). */
export async function listItems(tx: Tx, assessmentId: string): Promise<ItemRow[]> {
  const rows = await tx
    .selectFrom('assessment_items as ai')
    .innerJoin('questions as q', 'q.id', 'ai.question_id')
    .leftJoin('answers as ans', (j) =>
      j.onRef('ans.assessment_id', '=', 'ai.assessment_id').onRef('ans.question_id', '=', 'q.id'),
    )
    .select([
      'ai.position',
      'q.id as question_id',
      'q.objective_id',
      'q.type',
      'q.difficulty',
      'q.body',
      'ans.response',
      'ans.answered_at',
      'ans.score',
      'ans.is_correct',
      'ans.feedback',
      'ans.grading',
      'ans.graded_at',
    ])
    .where('ai.assessment_id', '=', assessmentId)
    .orderBy('ai.position')
    .execute();
  return rows.map((r) => {
    const response = r.response === null ? null : (AnswerInput.safeParse(r.response).data ?? null);
    const graded =
      r.graded_at !== null && r.score !== null && r.is_correct !== null
        ? {
            score: Number(r.score),
            correct: r.is_correct,
            feedback: r.feedback,
            steps: StoredGrading.safeParse(r.grading).data?.steps ?? [],
          }
        : null;
    return {
      position: r.position,
      questionId: r.question_id,
      objectiveId: r.objective_id,
      type: r.type,
      difficulty: r.difficulty,
      body: r.body,
      response,
      answeredAt: r.answered_at,
      graded,
    };
  });
}

export interface StudentProfileRow {
  level: 'primary' | 'secondary' | 'advanced';
  grade: number;
  timezone: string;
  weeklyGoalMinutes: number | null;
  /** Known interest ids (DB-18); question generation gets their i18n labels (M01-R05). */
  interests: InterestId[];
  /** Guardian-typed extra interest: prompt wording only, never logged. */
  interestOther: string | null;
  familyLocale: string;
}

export async function findStudentProfile(
  tx: Tx,
  studentId: string,
): Promise<StudentProfileRow | undefined> {
  const row = await tx
    .selectFrom('students as s')
    .innerJoin('families as f', 'f.id', 's.family_id')
    .select([
      's.level',
      's.grade',
      'f.timezone',
      's.weekly_goal_minutes',
      's.interests',
      's.interest_other',
      'f.locale',
    ])
    .where('s.id', '=', studentId)
    .executeTakeFirst();
  return row
    ? {
        level: row.level,
        grade: row.grade,
        timezone: row.timezone,
        weeklyGoalMinutes: row.weekly_goal_minutes,
        interests: row.interests.flatMap((i) => InterestId.safeParse(i).data ?? []),
        interestOther: row.interest_other,
        familyLocale: row.locale,
      }
    : undefined;
}

export interface TopicRow {
  id: string;
  title: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
}

export async function findTopics(
  tx: Tx,
  studentId: string,
  topicIds: readonly string[],
): Promise<TopicRow[]> {
  if (topicIds.length === 0) return [];
  const rows = await tx
    .selectFrom('topics as t')
    .innerJoin('subjects as sub', 'sub.id', 't.subject_id')
    .select(['t.id', 't.title', 't.subject_id', 'sub.code', 'sub.name_es'])
    .where('t.student_id', '=', studentId)
    .where('t.id', 'in', topicIds)
    .orderBy('t.position')
    .orderBy('t.id')
    .execute();
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    subjectId: r.subject_id,
    subjectCode: r.code,
    subjectName: r.name_es,
  }));
}

/** BE-GRD-06: topics of an exam that targets the student (own topics only). */
export async function findEventTopicIds(
  tx: Tx,
  studentId: string,
  eventId: string,
): Promise<string[] | null> {
  const event = await tx
    .selectFrom('school_events as e')
    .innerJoin('school_event_students as es', 'es.event_id', 'e.id')
    .select('e.id')
    .where('e.id', '=', eventId)
    .where('es.student_id', '=', studentId)
    .where('e.status', '<>', 'cancelled')
    .executeTakeFirst();
  if (!event) return null;
  const rows = await tx
    .selectFrom('school_event_topics as et')
    .innerJoin('topics as t', 't.id', 'et.topic_id')
    .select('t.id')
    .where('et.event_id', '=', eventId)
    .where('t.student_id', '=', studentId)
    .execute();
  return rows.map((r) => r.id);
}

export interface ObjectiveRow {
  id: string;
  topicId: string;
  title: string;
  description: string | null;
}

export async function findObjectives(tx: Tx, topicIds: readonly string[]): Promise<ObjectiveRow[]> {
  if (topicIds.length === 0) return [];
  const rows = await tx
    .selectFrom('learning_objectives')
    .select(['id', 'topic_id', 'title', 'description'])
    .where('topic_id', 'in', topicIds)
    .orderBy('position')
    .orderBy('id')
    .execute();
  return rows.map((r) => ({
    id: r.id,
    topicId: r.topic_id,
    title: r.title,
    description: r.description,
  }));
}

export interface MasteryRow {
  objectiveId: string;
  score: number;
  status: 'not_seen' | 'in_progress' | 'needs_reinforcement' | 'mastered';
}

export async function findMastery(
  tx: Tx,
  studentId: string,
  objectiveIds: readonly string[],
): Promise<Map<string, MasteryRow>> {
  if (objectiveIds.length === 0) return new Map();
  const rows = await tx
    .selectFrom('mastery')
    .select(['objective_id', 'score', 'status'])
    .where('student_id', '=', studentId)
    .where('objective_id', 'in', objectiveIds)
    .execute();
  return new Map(
    rows.map((r) => [
      r.objective_id,
      { objectiveId: r.objective_id, score: Number(r.score), status: r.status },
    ]),
  );
}

/** Objectives some tutoring session marked `understood` (BE-ENG-14). */
export async function findUnderstoodObjectives(
  tx: Tx,
  studentId: string,
  objectiveIds: readonly string[],
): Promise<Set<string>> {
  if (objectiveIds.length === 0) return new Set();
  const rows = await tx
    .selectFrom('session_pillars as sp')
    .innerJoin('tutoring_sessions as s', 's.id', 'sp.session_id')
    .select('sp.objective_id')
    .distinct()
    .where('s.student_id', '=', studentId)
    .where('sp.status', '=', 'understood')
    .where('sp.objective_id', 'in', objectiveIds)
    .execute();
  return new Set(rows.map((r) => r.objective_id));
}

/** Last graded answer per objective (adaptive start difficulty, BE-GRD-05). */
export async function findLastAnswers(
  tx: Tx,
  studentId: string,
  objectiveIds: readonly string[],
): Promise<Map<string, { difficulty: Difficulty; correct: boolean }>> {
  if (objectiveIds.length === 0) return new Map();
  const rows = await tx
    .selectFrom('answers as a')
    .innerJoin('questions as q', 'q.id', 'a.question_id')
    .select(['q.objective_id', 'q.difficulty', 'a.is_correct'])
    .distinctOn('q.objective_id')
    .where('a.student_id', '=', studentId)
    .where('a.is_correct', 'is not', null)
    .where('q.objective_id', 'in', objectiveIds)
    .orderBy('q.objective_id')
    .orderBy('a.answered_at', 'desc')
    .execute();
  return new Map(
    rows.map((r) => [
      r.objective_id,
      {
        difficulty: r.difficulty <= 1 ? 1 : r.difficulty >= 3 ? 3 : 2,
        correct: r.is_correct === true,
      },
    ]),
  );
}

/** BE-GRD-07: the student's questions on these objectives never shown nor answered. */
export async function findUnseenQuestions(
  tx: Tx,
  studentId: string,
  objectiveIds: readonly string[],
): Promise<{ id: string; objectiveId: string; type: QuestionType; difficulty: number }[]> {
  if (objectiveIds.length === 0) return [];
  const rows = await tx
    .selectFrom('questions as q')
    .select(['q.id', 'q.objective_id', 'q.type', 'q.difficulty'])
    .where('q.student_id', '=', studentId)
    .where('q.objective_id', 'in', objectiveIds)
    .where('q.origin', 'in', ['assessment', 'bank'])
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('answers as a')
            .select(sql`1`.as('x'))
            .whereRef('a.question_id', '=', 'q.id'),
        ),
      ),
    )
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('assessment_items as ai')
            .select(sql`1`.as('x'))
            .whereRef('ai.question_id', '=', 'q.id'),
        ),
      ),
    )
    .orderBy('q.created_at')
    .execute();
  return rows.map((r) => ({
    id: r.id,
    objectiveId: r.objective_id,
    type: r.type,
    difficulty: r.difficulty,
  }));
}
