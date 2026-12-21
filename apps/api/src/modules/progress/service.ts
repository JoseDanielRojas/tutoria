// Progress and mastery views (specs/backend.md §4 Progress, §8 BE-ENG-01..05, DB-22). Every read
// runs under the caller's claims (RLS): a guardian sees the family's students, a student only
// itself.
import type {
  AlertsResponse,
  MasteryHistoryResponse,
  MasteryResponse,
  ObjectiveMastery,
  ProgressResponse,
} from '@tutoria/contracts';
import { withUserContext, type DB } from '@tutoria/db';
import { localDateOf } from '@tutoria/engine';
import { sql, type Transaction } from 'kysely';
import type { ApiDeps } from '../../deps.ts';
import type { AuthContext, GuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { requireStudentConsents } from '../consents/service.ts';
import { activeDays, streakDays, studyMinutes, weekOf } from './activity.ts';

type Tx = Transaction<DB>;
type FamilyAuth = Extract<AuthContext, { kind: 'guardian' | 'student' }>;

const DAY_MS = 86_400_000;
/** How far back the streak looks. */
const STREAK_WINDOW_DAYS = 120;
/** Alerts: exams in the next N days. */
const UPCOMING_EXAM_DAYS = 14;
/** Alerts: a topic is weak below this average score after enough evidence (BE-ENG-02). */
const WEAK_SCORE = 40;
const WEAK_MIN_EVIDENCE = 3;
const HISTORY_LIMIT = 500;

/** The student must be visible under RLS (and be the caller itself for a student). */
async function loadStudent(
  tx: Tx,
  auth: FamilyAuth,
  studentId: string,
): Promise<{ timezone: string; weeklyGoalMinutes: number | null }> {
  if (auth.kind === 'student' && auth.studentId !== studentId) throw new AppError('NOT_FOUND');
  const row = await tx
    .selectFrom('students as s')
    .innerJoin('families as f', 'f.id', 's.family_id')
    .select(['f.timezone', 's.weekly_goal_minutes'])
    .where('s.id', '=', studentId)
    .executeTakeFirst();
  if (!row) throw new AppError('NOT_FOUND');
  return { timezone: row.timezone, weeklyGoalMinutes: row.weekly_goal_minutes };
}

async function readAs<R>(
  api: ApiDeps,
  auth: FamilyAuth,
  studentId: string,
  fn: (tx: Tx, student: { timezone: string; weeklyGoalMinutes: number | null }) => Promise<R>,
): Promise<R> {
  const result = await withUserContext(api.db, auth.claims, async (tx) =>
    fn(tx, await loadStudent(tx, auth, studentId)),
  );
  await requireStudentConsents(api, auth.familyId, studentId, ['minor_profile']);
  return result;
}

/** `GET /v1/students/:id/progress`: coverage per subject, streak, weekly minutes. */
export function getProgress(
  api: ApiDeps,
  auth: FamilyAuth,
  studentId: string,
): Promise<ProgressResponse> {
  const now = api.now();
  return readAs(api, auth, studentId, async (tx, student) => {
    const coverage = await tx
      .selectFrom('subject_coverage as c')
      .innerJoin('subjects as s', 's.id', 'c.subject_id')
      .select([
        'c.subject_id',
        's.code',
        's.name_es',
        'c.objectives_total',
        'c.objectives_seen',
        'c.objectives_assessed',
        'c.objectives_mastered',
        'c.objectives_to_reinforce',
      ])
      .where('c.student_id', '=', studentId)
      .orderBy('s.name_es')
      .execute();
    const { weekStart, startsAt } = weekOf(now, student.timezone);
    const days = await activeDays(
      tx,
      studentId,
      student.timezone,
      new Date(now.getTime() - STREAK_WINDOW_DAYS * DAY_MS),
    );
    return {
      studentId,
      subjects: coverage.map((c) => ({
        subjectId: c.subject_id ?? '',
        subjectCode: c.code,
        subjectName: c.name_es,
        objectivesTotal: Number(c.objectives_total ?? 0),
        objectivesSeen: Number(c.objectives_seen ?? 0),
        objectivesAssessed: Number(c.objectives_assessed ?? 0),
        objectivesMastered: Number(c.objectives_mastered ?? 0),
        objectivesToReinforce: Number(c.objectives_to_reinforce ?? 0),
      })),
      streakDays: streakDays(days, localDateOf(now, student.timezone)),
      weekStart,
      weeklyMinutes: await studyMinutes(tx, studentId, startsAt, now),
      weeklyGoalMinutes: student.weeklyGoalMinutes,
    };
  });
}

async function objectiveMastery(
  tx: Tx,
  studentId: string,
  filter: { subjectId?: string; topicIds?: readonly string[] } = {},
): Promise<ObjectiveMastery[]> {
  let q = tx
    .selectFrom('learning_objectives as lo')
    .innerJoin('topics as t', 't.id', 'lo.topic_id')
    .leftJoin('mastery as m', (j) =>
      j.onRef('m.objective_id', '=', 'lo.id').onRef('m.student_id', '=', 't.student_id'),
    )
    .select([
      'lo.id',
      'lo.title',
      't.id as topic_id',
      't.title as topic_title',
      't.subject_id',
      'm.status',
      'm.score',
      'm.seen_in_session',
      'm.assessed',
      'm.evidence_count',
      'm.last_practiced_at',
      'm.mastered_at',
      'm.next_review_at',
    ])
    .where('t.student_id', '=', studentId)
    .orderBy('t.position')
    .orderBy('t.id')
    .orderBy('lo.position')
    .orderBy('lo.id');
  if (filter.subjectId !== undefined) q = q.where('t.subject_id', '=', filter.subjectId);
  if (filter.topicIds !== undefined) {
    if (filter.topicIds.length === 0) return [];
    q = q.where('t.id', 'in', filter.topicIds);
  }
  const rows = await q.execute();
  return rows.map((r) => ({
    objectiveId: r.id,
    title: r.title,
    topicId: r.topic_id,
    topicTitle: r.topic_title,
    subjectId: r.subject_id,
    status: r.status ?? 'not_seen',
    score: r.score === null ? 0 : Number(r.score),
    seenInSession: r.seen_in_session ?? false,
    assessed: r.assessed ?? false,
    evidenceCount: r.evidence_count ?? 0,
    lastPracticedAt: r.last_practiced_at?.toISOString() ?? null,
    masteredAt: r.mastered_at?.toISOString() ?? null,
    nextReviewAt: r.next_review_at?.toISOString() ?? null,
  }));
}

/** `GET /v1/students/:id/mastery?subjectId`: every objective, `not_seen` when no evidence. */
export function getMastery(
  api: ApiDeps,
  auth: FamilyAuth,
  studentId: string,
  subjectId: string | undefined,
): Promise<MasteryResponse> {
  return readAs(api, auth, studentId, async (tx) => ({
    studentId,
    objectives: await objectiveMastery(tx, studentId, subjectId === undefined ? {} : { subjectId }),
  }));
}

/** `GET /v1/students/:id/mastery-history?objectiveId` (BE-ENG-04, "avance" chart). */
export function getMasteryHistory(
  api: ApiDeps,
  auth: FamilyAuth,
  studentId: string,
  objectiveId: string | undefined,
): Promise<MasteryHistoryResponse> {
  return readAs(api, auth, studentId, async (tx) => {
    let q = tx
      .selectFrom('mastery_events')
      .select([
        'id',
        'objective_id',
        'created_at',
        'source',
        'score_before',
        'score_after',
        'status_after',
      ])
      .where('student_id', '=', studentId)
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .limit(HISTORY_LIMIT);
    if (objectiveId !== undefined) q = q.where('objective_id', '=', objectiveId);
    const rows = (await q.execute()).reverse();
    return {
      studentId,
      objectiveId: objectiveId ?? null,
      events: rows.map((r) => ({
        objectiveId: r.objective_id,
        at: r.created_at.toISOString(),
        source: r.source as MasteryHistoryResponse['events'][number]['source'],
        scoreBefore: Number(r.score_before),
        scoreAfter: Number(r.score_after),
        statusAfter: r.status_after,
      })),
    };
  });
}

const mean = (xs: readonly number[]): number =>
  xs.length === 0 ? 0 : Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100;

/**
 * `GET /v1/students/:id/alerts` (G): weak topics, pillars to reinforce, upcoming exams whose
 * topics are not mastered yet.
 */
export function getAlerts(
  api: ApiDeps,
  auth: GuardianAuth,
  studentId: string,
): Promise<AlertsResponse> {
  const now = api.now();
  return readAs(api, auth, studentId, async (tx) => {
    const objectives = await objectiveMastery(tx, studentId);
    const byTopic = new Map<string, ObjectiveMastery[]>();
    for (const o of objectives) byTopic.set(o.topicId, [...(byTopic.get(o.topicId) ?? []), o]);

    const weakTopics = [...byTopic.values()]
      .map((list) => {
        const first = list[0];
        const withEvidence = list.filter((o) => o.evidenceCount > 0);
        const evidence = withEvidence.reduce((n, o) => n + o.evidenceCount, 0);
        const averageScore = mean(withEvidence.map((o) => o.score));
        const toReinforce = list.filter((o) => o.status === 'needs_reinforcement').length;
        const weak =
          toReinforce > 0 || (evidence >= WEAK_MIN_EVIDENCE && averageScore < WEAK_SCORE);
        return first && weak
          ? {
              topicId: first.topicId,
              title: first.topicTitle,
              subjectId: first.subjectId,
              averageScore,
              objectivesToReinforce: toReinforce,
            }
          : null;
      })
      .filter((t) => t !== null)
      .sort((a, b) => a.averageScore - b.averageScore);

    const pillarsToReinforce = objectives
      .filter((o) => o.status === 'needs_reinforcement')
      .map((o) => ({
        objectiveId: o.objectiveId,
        title: o.title,
        topicId: o.topicId,
        topicTitle: o.topicTitle,
        score: o.score,
      }));

    const exams = await tx
      .selectFrom('school_events as e')
      .innerJoin('school_event_students as es', 'es.event_id', 'e.id')
      .select([
        'e.id',
        'e.title',
        'e.starts_at',
        'e.subject_id',
        sql<
          string[]
        >`array(select et.topic_id from school_event_topics et where et.event_id = e.id)`.as(
          'topic_ids',
        ),
      ])
      .where('es.student_id', '=', studentId)
      .where('e.type', '=', 'exam')
      .where('e.status', '<>', 'cancelled')
      .where('e.starts_at', '>=', now)
      .where('e.starts_at', '<', new Date(now.getTime() + UPCOMING_EXAM_DAYS * DAY_MS))
      .orderBy('e.starts_at')
      .execute();
    const upcomingExams = exams
      .map((e) => {
        const topics = e.topic_ids.flatMap((topicId) => {
          const list = byTopic.get(topicId) ?? [];
          const first = list[0];
          return first
            ? [
                {
                  topicId,
                  title: first.topicTitle,
                  averageScore: mean(list.map((o) => o.score)),
                  mastered: list.every((o) => o.status === 'mastered'),
                },
              ]
            : [];
        });
        return {
          eventId: e.id,
          title: e.title,
          startsAt: e.starts_at.toISOString(),
          subjectId: e.subject_id,
          averageScore: mean(topics.map((t) => t.averageScore)),
          topics,
        };
      })
      // Low mastery: some evaluated topic is not mastered yet (exams without topics are skipped).
      .filter((e) => e.topics.length > 0 && e.topics.some((t) => !t.mastered));

    return { studentId, weakTopics, pillarsToReinforce, upcomingExams };
  });
}
