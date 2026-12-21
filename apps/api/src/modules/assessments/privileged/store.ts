// Service-role writes of the assessment flow (actor `grader`, DB-04, DB-12, DB-15):
// questions + their keys (`question_keys` is service-only), answer grading fields, the student
// model (via grading/privileged/learning-record) and the assessment result. Every statement is
// filtered by the family and student the caller already validated under RLS.
import { AnswerKey, splitQuestion, type AskQuestionInput } from '@tutoria/ai';
import type { AnswerInput, AssessmentMode } from '@tutoria/contracts';
import type { Db } from '@tutoria/db';
import { withServiceRole } from '@tutoria/db/service';
import type {
  AchievementCandidate,
  AssessmentResult,
  Evidence,
  GraderKind,
  MasteryRecord,
} from '@tutoria/engine';
import { sql } from 'kysely';
import type { GradedAnswer, QuestionKey } from '../../grading/grade.ts';
import {
  loadMasteryConfig,
  recordAssessmentOutcomes,
  recordEvidence,
  storeAchievements,
  upsertMisconceptions,
  type ServiceTx,
  type StudentRef,
} from '../../grading/privileged/learning-record.ts';

const scope = (familyId: string, reason: string) =>
  ({ actor: 'grader', familyId, reason }) as const;

export interface NewQuestion {
  objectiveId: string;
  question: AskQuestionInput;
  explanation: string | null;
}

async function insertQuestion(
  tx: ServiceTx,
  ref: StudentRef,
  q: NewQuestion,
  origin: 'assessment' | 'bank',
): Promise<string> {
  // DB-12: the body is client-safe; the key goes to question_keys only.
  const { body, key } = splitQuestion(q.question);
  const { id } = await tx
    .insertInto('questions')
    .values({
      family_id: ref.familyId,
      student_id: ref.studentId,
      objective_id: q.objectiveId,
      origin,
      type: q.question.type,
      difficulty: q.question.difficulty,
      body: JSON.stringify(body),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await tx
    .insertInto('question_keys')
    .values({
      question_id: id,
      family_id: ref.familyId,
      answer_key: JSON.stringify(key.answerKey),
      rubric: key.rubric === null ? null : JSON.stringify(key.rubric),
      explanation: q.explanation,
    })
    .execute();
  return id;
}

export interface NewAssessment {
  topicId: string;
  eventId: string | null;
  mode: AssessmentMode;
  unprepared: boolean;
  timeLimitSeconds: number | null;
  startedAt: Date;
  /** In order; each is a reused bank question or a new one. */
  items: Array<{ questionId: string } | { question: NewQuestion }>;
}

/** Creates the assessment, its new questions + keys and its items in one transaction. */
export function persistAssessment(db: Db, ref: StudentRef, a: NewAssessment): Promise<string> {
  return withServiceRole(db, scope(ref.familyId, 'assessment.create'), async (tx) => {
    const { id } = await tx
      .insertInto('assessments')
      .values({
        family_id: ref.familyId,
        student_id: ref.studentId,
        topic_id: a.topicId,
        event_id: a.eventId,
        mode: a.mode,
        unprepared: a.unprepared,
        time_limit_seconds: a.timeLimitSeconds,
        started_at: a.startedAt,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    let position = 0;
    for (const item of a.items) {
      const questionId =
        'questionId' in item
          ? item.questionId
          : await insertQuestion(tx, ref, item.question, 'assessment');
      await tx
        .insertInto('assessment_items')
        .values({ assessment_id: id, question_id: questionId, family_id: ref.familyId, position })
        .execute();
      position += 1;
    }
    return id;
  });
}

/** BE-GRD-05: similar questions for wrong answers, kept in the bank for a later assessment. */
export function storeBankQuestions(
  db: Db,
  ref: StudentRef,
  questions: readonly NewQuestion[],
): Promise<void> {
  if (questions.length === 0) return Promise.resolve();
  return withServiceRole(db, scope(ref.familyId, 'question.bank'), async (tx) => {
    for (const q of questions) await insertQuestion(tx, ref, q, 'bank');
  });
}

/** Answer keys for grading (server only, never returned to a client before answering). */
export function loadQuestionKey(
  db: Db,
  familyId: string,
  questionId: string,
): Promise<QuestionKey | null> {
  return withServiceRole(db, scope(familyId, 'question.key'), async (tx, s) => {
    const row = await tx
      .selectFrom('question_keys')
      .select(['answer_key', 'rubric', 'explanation'])
      .where('family_id', '=', s.familyId ?? '')
      .where('question_id', '=', questionId)
      .executeTakeFirst();
    if (!row) return null;
    const answerKey = AnswerKey.safeParse(row.answer_key);
    if (!answerKey.success) return null;
    return {
      answerKey: answerKey.data,
      rubric: typeof row.rubric === 'string' ? row.rubric : null,
      explanation: row.explanation,
    };
  });
}

export interface SaveAnswerInput {
  assessmentId: string;
  questionId: string;
  objectiveId: string;
  subjectId: string;
  difficulty: 1 | 2 | 3;
  mode: AssessmentMode;
  input: AnswerInput;
  photoPath: string | null;
  graded: GradedAnswer;
  at: Date;
}

/**
 * Stores the answer with its grade (DB-15 grading fields), upserts misconceptions (BE-GRD-04)
 * and, in practice mode, records the mastery evidence right away. Mock exam evidence waits for
 * submit so progress cannot reveal results early (BE-GRD-05).
 */
export function saveGradedAnswer(
  db: Db,
  ref: StudentRef,
  a: SaveAnswerInput,
): Promise<{ answerId: string }> {
  return withServiceRole(db, scope(ref.familyId, 'answer.grade'), async (tx) => {
    const grading = {
      ...a.graded.grading,
      steps: a.graded.steps,
      misconceptionTags: a.graded.misconceptionTags,
    };
    const values = {
      response: JSON.stringify(a.input),
      photo_path: a.photoPath,
      score: a.graded.score,
      is_correct: a.graded.correct,
      feedback: a.graded.feedback,
      grading: JSON.stringify(grading),
      graded_by: a.graded.gradedBy satisfies GraderKind,
      answered_at: a.at,
      graded_at: a.at,
    };
    const { id } = await tx
      .insertInto('answers')
      .values({
        ...values,
        family_id: ref.familyId,
        student_id: ref.studentId,
        question_id: a.questionId,
        assessment_id: a.assessmentId,
      })
      .onConflict((oc) =>
        oc
          .columns(['assessment_id', 'question_id'])
          .where('assessment_id', 'is not', null)
          .doUpdateSet(values),
      )
      .returning('id')
      .executeTakeFirstOrThrow();
    await upsertMisconceptions(tx, ref, {
      subjectId: a.subjectId,
      objectiveId: a.objectiveId,
      tags: a.graded.misconceptionTags,
      at: a.at,
    });
    if (a.mode === 'practice') {
      const config = await loadMasteryConfig(tx);
      await recordEvidence(
        tx,
        ref,
        a.objectiveId,
        evidenceOf('practice', id, a.graded.score, a.difficulty, a.at),
        config,
        a.at,
      );
    }
    return { answerId: id };
  });
}

const evidenceOf = (
  source: 'practice' | 'mock_exam',
  answerId: string,
  result: number,
  difficulty: 1 | 2 | 3,
  at: Date,
): Evidence => ({ source, sourceId: answerId, result, difficulty, at: at.toISOString() });

export interface FinalizeInput {
  assessmentId: string;
  mode: AssessmentMode;
  timeZone: string;
  at: Date;
  score: number;
  /** Mock exams: graded answers whose evidence is recorded now. */
  mockEvidence: Array<{
    answerId: string;
    objectiveId: string;
    result: number;
    difficulty: 1 | 2 | 3;
    answeredAt: Date;
  }>;
  outcomes: Array<{ objectiveId: string; topicId: string; result: number }>;
  /** Extra achievement candidates (weekly goal). */
  extraAchievements: AchievementCandidate[];
}

/**
 * Submit (BE-GRD-05, BE-ENG-02..05): records mock evidence, applies each pillar's result to
 * mastery (history from earlier assessments), stores achievements + notifications and closes the
 * assessment as `graded`. Idempotent: an already closed assessment is left untouched.
 */
export function finalizeAssessment(
  db: Db,
  ref: StudentRef,
  f: FinalizeInput,
): Promise<{ records: Map<string, MasteryRecord>; achievements: AchievementCandidate[] } | null> {
  return withServiceRole(db, scope(ref.familyId, 'assessment.submit'), async (tx) => {
    const closed = await tx
      .updateTable('assessments')
      .set({ status: 'graded', score: f.score, submitted_at: f.at })
      .where('id', '=', f.assessmentId)
      .where('family_id', '=', ref.familyId)
      .where('student_id', '=', ref.studentId)
      .where('status', '=', 'in_progress')
      .returning('id')
      .executeTakeFirst();
    if (!closed) return null;
    const config = await loadMasteryConfig(tx);
    for (const e of f.mockEvidence) {
      await recordEvidence(
        tx,
        ref,
        e.objectiveId,
        evidenceOf('mock_exam', e.answerId, e.result, e.difficulty, e.answeredAt),
        config,
        f.at,
      );
    }
    const history = await assessmentHistory(
      tx,
      ref,
      f.assessmentId,
      f.outcomes.map((o) => o.objectiveId),
    );
    const result = await recordAssessmentOutcomes(
      tx,
      ref,
      f.outcomes.map((o) => ({
        objectiveId: o.objectiveId,
        topicId: o.topicId,
        outcome: {
          assessmentId: f.assessmentId,
          mode: f.mode,
          result: o.result,
          at: f.at.toISOString(),
        },
        history: history.get(o.objectiveId) ?? [],
      })),
      f.timeZone,
      config,
      f.at,
    );
    const achievements = await storeAchievements(tx, ref, [
      ...result.achievements,
      ...f.extraAchievements,
    ]);
    return { records: result.records, achievements };
  });
}

/** Earlier per-objective results of the student's closed assessments (unanswered = 0). */
async function assessmentHistory(
  tx: ServiceTx,
  ref: StudentRef,
  excludeId: string,
  objectiveIds: readonly string[],
): Promise<Map<string, AssessmentResult[]>> {
  const out = new Map<string, AssessmentResult[]>();
  if (objectiveIds.length === 0) return out;
  const rows = await tx
    .selectFrom('assessments as a')
    .innerJoin('assessment_items as ai', 'ai.assessment_id', 'a.id')
    .innerJoin('questions as q', 'q.id', 'ai.question_id')
    .leftJoin('answers as ans', (j) =>
      j.onRef('ans.assessment_id', '=', 'a.id').onRef('ans.question_id', '=', 'q.id'),
    )
    .select([
      'a.id',
      'a.mode',
      'a.submitted_at',
      'q.objective_id',
      sql<string>`avg(coalesce(ans.score, 0))`.as('result'),
    ])
    .where('a.family_id', '=', ref.familyId)
    .where('a.student_id', '=', ref.studentId)
    .where('a.status', 'in', ['submitted', 'graded'])
    .where('a.id', '<>', excludeId)
    .where('a.submitted_at', 'is not', null)
    .where('q.objective_id', 'in', objectiveIds)
    .groupBy(['a.id', 'a.mode', 'a.submitted_at', 'q.objective_id'])
    .execute();
  for (const r of rows) {
    if (r.submitted_at === null) continue;
    const list = out.get(r.objective_id) ?? [];
    list.push({
      assessmentId: r.id,
      mode: r.mode,
      result: Number(r.result),
      at: r.submitted_at.toISOString(),
    });
    out.set(r.objective_id, list);
  }
  return out;
}
