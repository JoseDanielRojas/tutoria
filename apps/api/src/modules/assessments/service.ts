// Assessments (specs/backend.md §4 Assessments, §7 BE-GRD-01..07, §8 BE-ENG-01..05).
// Reads and access checks run under the caller's claims (RLS); writes that touch server-only
// data (question keys, grading fields, mastery) go through ./privileged/store.ts.
import { generateAssessmentQuestions, interestLabels, type QuestionSlotRequest } from '@tutoria/ai';
import type {
  AnswerInput,
  AnswerResponse,
  Assessment,
  AssessmentItem,
  CreateAssessmentRequest,
  PillarResult,
} from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import {
  assessmentScore,
  clampDifficulty,
  detectWeeklyGoal,
  fillFromBank,
  nextDifficulty,
  outcomesByObjective,
  planAssessment,
  startDifficulty,
  type AchievementCandidate,
} from '@tutoria/engine';
import { resolveLocale } from '@tutoria/i18n';
import type { ApiDeps } from '../../deps.ts';
import type { AuthContext, StudentAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { requireStudentConsents } from '../consents/service.ts';
import { assertAnswerFits, gradeAnswer, type GradedAnswer } from '../grading/grade.ts';
import { QuestionBody, toAssessmentQuestion } from '../grading/question-body.ts';
import { studyMinutes, weekOf } from '../progress/activity.ts';
import {
  finalizeAssessment,
  loadQuestionKey,
  persistAssessment,
  saveGradedAnswer,
  storeBankQuestions,
  type NewQuestion,
} from './privileged/store.ts';
import {
  findAssessment,
  findEventTopicIds,
  findLastAnswers,
  findMastery,
  findObjectives,
  findStudentProfile,
  findTopics,
  findUnderstoodObjectives,
  findUnseenQuestions,
  listItems,
  type AssessmentRow,
  type ItemRow,
  type StudentProfileRow,
  type Tx,
} from './repo.ts';
import { uploadsPhotoResolver } from '../uploads/privileged/answer-photos.ts';

/** Grace after a mock exam's deadline for answers already in flight. */
const DEADLINE_GRACE_MS = 30_000;
/** At most this many similar questions are generated per submit (BE-GRD-05). */
const MAX_SIMILAR_QUESTIONS = 5;

type TutorClaims = Extract<AuthContext, { kind: 'guardian' | 'student' }>;

const conflict = (reason: string, message: string) =>
  new AppError('CONFLICT', undefined, message, { reason });

/** S only: a student acts on itself; another id is `NOT_FOUND` (never reveals siblings). */
function assertSelf(auth: StudentAuth, studentId: string): void {
  if (auth.studentId !== studentId) throw new AppError('NOT_FOUND');
}

const deadlineOf = (a: AssessmentRow): Date | null =>
  a.time_limit_seconds === null
    ? null
    : new Date(a.started_at.getTime() + a.time_limit_seconds * 1000);

const isClosed = (a: AssessmentRow): boolean => a.status !== 'in_progress';

/** Whether item results may be shown: practice always, mock exams only once closed. */
const showsResults = (a: AssessmentRow): boolean => a.mode === 'practice' || isClosed(a);

async function pillarResults(
  tx: Tx,
  a: AssessmentRow,
  items: readonly ItemRow[],
): Promise<PillarResult[]> {
  const outcomes = outcomesByObjective(
    items.map((i) => ({ objectiveId: i.objectiveId, score: i.graded?.score ?? null })),
  );
  const ids = outcomes.map((o) => o.objectiveId);
  const titles = new Map(
    (
      await tx
        .selectFrom('learning_objectives')
        .select(['id', 'title'])
        .where('id', 'in', ids.length > 0 ? ids : [''])
        .execute()
    ).map((o) => [o.id, o.title]),
  );
  const mastery = await findMastery(tx, a.student_id, ids);
  return outcomes.map((o) => ({
    objectiveId: o.objectiveId,
    title: titles.get(o.objectiveId) ?? '',
    items: o.items,
    answered: o.answered,
    result: o.result,
    masteryStatus: mastery.get(o.objectiveId)?.status ?? 'not_seen',
    masteryScore: mastery.get(o.objectiveId)?.score ?? 0,
  }));
}

/** Assessment as the app sees it. Mock exam results stay hidden until submit (BE-GRD-05). */
async function viewTx(tx: Tx, id: string): Promise<Assessment> {
  const a = await findAssessment(tx, id);
  if (!a) throw new AppError('NOT_FOUND');
  const items = await listItems(tx, id);
  const reveal = showsResults(a);
  const deadline = deadlineOf(a);
  return {
    id: a.id,
    studentId: a.student_id,
    topicId: a.topic_id,
    eventId: a.event_id,
    mode: a.mode,
    status: a.status,
    unprepared: a.unprepared,
    timeLimitSeconds: a.time_limit_seconds,
    startedAt: a.started_at.toISOString(),
    deadlineAt: deadline ? deadline.toISOString() : null,
    submittedAt: a.submitted_at ? a.submitted_at.toISOString() : null,
    score: isClosed(a) && a.score !== null ? Number(a.score) : null,
    items: items.map((i): AssessmentItem => ({
      question: toAssessmentQuestion(i),
      answered: i.response !== null,
      response: i.response,
      result: reveal ? i.graded : null,
    })),
    pillars: isClosed(a) ? await pillarResults(tx, a, items) : null,
  };
}

function claimsOf(auth: TutorClaims) {
  return auth.claims;
}

/** `GET /v1/assessments/:id` (G, S): questions without keys [BE-TUT-05]. */
export async function getAssessment(
  api: ApiDeps,
  auth: TutorClaims,
  id: string,
): Promise<Assessment> {
  const view = await withUserContext(api.db, claimsOf(auth), (tx) => viewTx(tx, id));
  await requireStudentConsents(api, auth.familyId, view.studentId, ['minor_profile']);
  return view;
}

/**
 * `POST /v1/assessments` (S) [BE-GRD-05..07]: plans 5-10 items (≥ 1 per pillar, mixed types,
 * adaptive start difficulty), reuses unseen bank questions, generates the rest through
 * packages/ai, stores keys server-side and returns the assessment without keys.
 */
export async function createAssessment(
  api: ApiDeps,
  auth: StudentAuth,
  body: CreateAssessmentRequest,
): Promise<Assessment> {
  assertSelf(auth, body.studentId);
  await requireStudentConsents(api, auth.familyId, auth.studentId);
  const studentId = auth.studentId;

  const ctx = await withUserContext(api.db, auth.claims, async (tx) => {
    const profile = await findStudentProfile(tx, studentId);
    if (!profile) throw new AppError('NOT_FOUND');
    let topicIds = [body.topicId];
    if (body.eventId !== undefined) {
      const eventTopics = await findEventTopicIds(tx, studentId, body.eventId);
      if (eventTopics === null) throw new AppError('NOT_FOUND');
      if (!eventTopics.includes(body.topicId)) {
        throw new AppError('VALIDATION', undefined, 'topicId is not evaluated by the event', [
          { path: ['topicId'], code: 'not_in_event' },
        ]);
      }
      topicIds = [body.topicId, ...eventTopics.filter((t) => t !== body.topicId)];
    }
    const topics = await findTopics(tx, studentId, topicIds);
    const main = topics.find((t) => t.id === body.topicId);
    if (!main) throw new AppError('NOT_FOUND');
    const objectives = await findObjectives(
      tx,
      topics.map((t) => t.id),
    );
    if (objectives.length === 0) {
      throw conflict('topic_without_objectives', 'The topic has no learning objectives yet');
    }
    const ids = objectives.map((o) => o.id);
    const [mastery, understood, lastAnswers, bank] = await Promise.all([
      findMastery(tx, studentId, ids),
      findUnderstoodObjectives(tx, studentId, ids),
      findLastAnswers(tx, studentId, ids),
      findUnseenQuestions(tx, studentId, ids),
    ]);
    return { profile, topics, main, objectives, mastery, understood, lastAnswers, bank };
  });

  // "unprepared": not every pillar was understood in a session (or already mastered).
  const unprepared = ctx.objectives.some(
    (o) => !ctx.understood.has(o.id) && ctx.mastery.get(o.id)?.status !== 'mastered',
  );
  const slots = fillFromBank(
    planAssessment({
      objectives: ctx.objectives.map((o) => ({
        objectiveId: o.id,
        masteryScore: ctx.mastery.get(o.id)?.score ?? 0,
        difficulty: startDifficulty(ctx.lastAnswers.get(o.id) ?? null),
      })),
      isMath: ctx.main.subjectCode === 'math',
    }),
    ctx.bank.map((q) => ({
      questionId: q.id,
      objectiveId: q.objectiveId,
      type: q.type,
      difficulty: clampDifficulty(q.difficulty),
    })),
  );

  const toGenerate: QuestionSlotRequest[] = slots
    .filter((s) => s.questionId === null)
    .map((s) => ({
      slot: s.position,
      objectiveId: s.objectiveId,
      type: s.type,
      difficulty: s.difficulty,
    }));
  const generated = await generateAssessmentQuestions(api.ai, {
    familyId: auth.familyId,
    studentId,
    level: ctx.profile.level,
    grade: ctx.profile.grade,
    subject: { code: ctx.main.subjectCode, name: ctx.main.subjectName },
    topic: { title: ctx.main.title },
    objectives: ctx.objectives.map((o) => ({
      id: o.id,
      title: o.title,
      description: o.description,
    })),
    slots: toGenerate,
    ...interestWording(ctx.profile),
  });
  const bySlot = new Map(generated.map((g) => [g.slot, g]));
  const items: Array<
    { objectiveId: string } & ({ questionId: string } | { question: NewQuestion })
  > = [];
  for (const s of slots) {
    if (s.questionId !== null) {
      items.push({ objectiveId: s.objectiveId, questionId: s.questionId });
      continue;
    }
    const g = bySlot.get(s.position);
    if (g) {
      items.push({
        objectiveId: s.objectiveId,
        question: { objectiveId: g.objectiveId, question: g.question, explanation: g.explanation },
      });
    }
  }
  // BE-GRD-05: at least one question per pillar, else the generation was not usable.
  const covered = new Set(items.map((i) => i.objectiveId));
  if (ctx.objectives.some((o) => !covered.has(o.id))) {
    api.logger.warn(
      { familyId: auth.familyId, studentId, missing: toGenerate.length - generated.length },
      'assessment generation incomplete',
    );
    throw new AppError('AI_UNAVAILABLE', undefined, 'Question generation incomplete', {
      retryable: true,
    });
  }

  const assessmentId = await persistAssessment(
    api.db,
    { familyId: auth.familyId, studentId },
    {
      topicId: body.topicId,
      eventId: body.eventId ?? null,
      mode: body.mode,
      unprepared,
      timeLimitSeconds: body.timeLimitSeconds ?? null,
      startedAt: api.now(),
      items,
    },
  );
  api.logger.info(
    {
      familyId: auth.familyId,
      studentId,
      assessmentId,
      mode: body.mode,
      items: items.length,
      reused: items.length - generated.length,
      unprepared,
    },
    'assessment created',
  );
  return withUserContext(api.db, auth.claims, (tx) => viewTx(tx, assessmentId));
}

const sameAnswer = (a: AnswerInput | null, b: AnswerInput): boolean =>
  a !== null && JSON.stringify(a) === JSON.stringify(b);

const toItemResult = (g: GradedAnswer) => ({
  correct: g.correct,
  score: g.score,
  feedback: g.feedback,
  steps: g.steps,
});

/**
 * `PUT /v1/assessments/:id/answers/:questionId` (S): grades the answer. Practice returns the
 * feedback; a mock exam only acknowledges (results at submit). Re-sending the same answer is
 * idempotent; a practice question cannot be re-answered differently; a mock answer can change
 * until submit.
 */
export async function answerQuestion(
  api: ApiDeps,
  auth: StudentAuth,
  assessmentId: string,
  questionId: string,
  input: AnswerInput,
): Promise<AnswerResponse> {
  const now = api.now();
  const ctx = await withUserContext(api.db, auth.claims, async (tx) => {
    const a = await findAssessment(tx, assessmentId);
    if (!a || a.student_id !== auth.studentId) throw new AppError('NOT_FOUND');
    const item = (await listItems(tx, assessmentId)).find((i) => i.questionId === questionId);
    if (!item) throw new AppError('NOT_FOUND');
    const profile = await findStudentProfile(tx, auth.studentId);
    const topic = (await findTopics(tx, auth.studentId, [a.topic_id]))[0];
    const objectiveTopic = await tx
      .selectFrom('learning_objectives as lo')
      .innerJoin('topics as t', 't.id', 'lo.topic_id')
      .innerJoin('subjects as s', 's.id', 't.subject_id')
      .select(['t.subject_id', 's.code'])
      .where('lo.id', '=', item.objectiveId)
      .executeTakeFirst();
    if (!profile || !topic || !objectiveTopic) throw new AppError('NOT_FOUND');
    return {
      a,
      item,
      profile,
      subjectId: objectiveTopic.subject_id,
      subjectCode: objectiveTopic.code,
    };
  });
  const { a, item } = ctx;
  await requireStudentConsents(api, auth.familyId, auth.studentId);

  const ack = (graded: {
    correct: boolean;
    score: number;
    feedback: string | null;
    steps: { ok: boolean; comment: string }[];
  }): AnswerResponse =>
    a.mode === 'practice'
      ? { mode: 'practice', questionId, result: graded }
      : { mode: 'mock_exam', questionId, accepted: true };

  if (sameAnswer(item.response, input) && item.graded) return ack(item.graded);
  if (isClosed(a)) throw conflict('assessment_closed', 'Assessment already submitted');
  const deadline = deadlineOf(a);
  if (deadline && now.getTime() > deadline.getTime() + DEADLINE_GRACE_MS) {
    throw conflict('time_expired', 'The mock exam time is over');
  }
  if (a.mode === 'practice' && item.response !== null) {
    throw conflict('already_answered', 'Practice questions are answered once');
  }

  const body = QuestionBody.parse(item.body);
  assertAnswerFits(item.type, body, input);

  let photoPath: string | null = null;
  let photoUrl: string | undefined;
  if (input.kind === 'photo') {
    // Photo answers go through `POST /v1/uploads` (purpose `answer_photo`, BE-ING-01).
    const photo = await uploadsPhotoResolver(api.db, api.storage, 'grader').resolve({
      familyId: auth.familyId,
      studentId: auth.studentId,
      uploadId: input.uploadId,
    });
    if (!photo) {
      throw new AppError('VALIDATION', undefined, 'Unknown upload', [
        { path: ['input', 'uploadId'], code: 'unknown_upload' },
      ]);
    }
    photoPath = photo.path;
    photoUrl = photo.url;
  }

  const key = await loadQuestionKey(api.db, auth.familyId, questionId);
  if (!key) throw new AppError('INTERNAL', undefined, 'Question key missing');
  const graded = await gradeAnswer(api.ai, {
    familyId: auth.familyId,
    studentId: auth.studentId,
    level: ctx.profile.level,
    subjectCode: ctx.subjectCode,
    type: item.type,
    body,
    key,
    input,
    ...(photoUrl === undefined ? {} : { photoUrl }),
  });
  await saveGradedAnswer(
    api.db,
    { familyId: auth.familyId, studentId: auth.studentId },
    {
      assessmentId,
      questionId,
      objectiveId: item.objectiveId,
      subjectId: ctx.subjectId,
      difficulty: clampDifficulty(item.difficulty),
      mode: a.mode,
      input,
      photoPath,
      graded,
      at: now,
    },
  );
  api.logger.info(
    {
      familyId: auth.familyId,
      studentId: auth.studentId,
      assessmentId,
      questionId,
      gradedBy: graded.gradedBy,
    },
    'answer graded',
  );
  return ack(toItemResult(graded));
}

/**
 * `POST /v1/assessments/:id/submit` (S): results per pillar, mastery (BE-ENG-02), achievements
 * (BE-ENG-05) and similar questions for wrong answers (BE-GRD-05). Re-submitting returns the
 * stored result.
 */
export async function submitAssessment(
  api: ApiDeps,
  auth: StudentAuth,
  assessmentId: string,
): Promise<Assessment> {
  const now = api.now();
  const ctx = await withUserContext(api.db, auth.claims, async (tx) => {
    const a = await findAssessment(tx, assessmentId);
    if (!a || a.student_id !== auth.studentId) throw new AppError('NOT_FOUND');
    const items = await listItems(tx, assessmentId);
    const objectives = await tx
      .selectFrom('learning_objectives')
      .select(['id', 'topic_id'])
      .where(
        'id',
        'in',
        items.map((i) => i.objectiveId),
      )
      .execute();
    const profile = await findStudentProfile(tx, auth.studentId);
    if (!profile) throw new AppError('NOT_FOUND');
    const { startsAt } = weekOf(now, profile.timezone);
    const minutesBefore = await studyMinutes(tx, auth.studentId, startsAt, now, assessmentId);
    const answerIds = await tx
      .selectFrom('answers')
      .select(['id', 'question_id'])
      .where('assessment_id', '=', assessmentId)
      .execute();
    return { a, items, objectives, profile, minutesBefore, answerIds };
  });
  if (isClosed(ctx.a)) {
    return withUserContext(api.db, auth.claims, (tx) => viewTx(tx, assessmentId));
  }
  await requireStudentConsents(api, auth.familyId, auth.studentId);

  const { a, items } = ctx;
  const topicOf = new Map(ctx.objectives.map((o) => [o.id, o.topic_id]));
  const answerIdOf = new Map(ctx.answerIds.map((r) => [r.question_id, r.id]));
  const outcomes = outcomesByObjective(
    items.map((i) => ({ objectiveId: i.objectiveId, score: i.graded?.score ?? null })),
  );
  const assessmentMinutes = Math.min(
    60,
    Math.max(0, Math.floor((now.getTime() - a.started_at.getTime()) / 60_000)),
  );
  const weekly = detectWeeklyGoal({
    goalMinutes: ctx.profile.weeklyGoalMinutes,
    minutesBefore: ctx.minutesBefore,
    minutesAfter: ctx.minutesBefore + assessmentMinutes,
    at: now.toISOString(),
  });
  const extra: AchievementCandidate[] = weekly ? [weekly] : [];
  const result = await finalizeAssessment(
    api.db,
    { familyId: auth.familyId, studentId: auth.studentId },
    {
      assessmentId,
      mode: a.mode,
      timeZone: ctx.profile.timezone,
      at: now,
      score: assessmentScore(
        items.map((i) => ({ objectiveId: i.objectiveId, score: i.graded?.score ?? null })),
      ),
      mockEvidence:
        a.mode === 'mock_exam'
          ? items.flatMap((i) => {
              const answerId = answerIdOf.get(i.questionId);
              return i.graded && answerId && i.answeredAt
                ? [
                    {
                      answerId,
                      objectiveId: i.objectiveId,
                      result: i.graded.score,
                      difficulty: clampDifficulty(i.difficulty),
                      answeredAt: i.answeredAt,
                    },
                  ]
                : [];
            })
          : [],
      outcomes: outcomes.map((o) => ({
        objectiveId: o.objectiveId,
        topicId: topicOf.get(o.objectiveId) ?? a.topic_id,
        result: o.result,
      })),
      extraAchievements: extra,
    },
  );
  if (result) {
    api.logger.info(
      {
        familyId: auth.familyId,
        studentId: auth.studentId,
        assessmentId,
        achievements: result.achievements.map((x) => x.kind),
      },
      'assessment submitted',
    );
    await scheduleSimilarQuestions(api, auth, ctx.profile, items);
  }
  return withUserContext(api.db, auth.claims, (tx) => viewTx(tx, assessmentId));
}

/**
 * M01-R05: interest labels (in the family's content locale, never ids) and the free-text extra
 * interest for question wording. Generated questions belong to one student (`questions.student_id`),
 * so a theme never reaches a sibling with different interests.
 */
function interestWording(profile: StudentProfileRow): {
  interests: string[];
  interestOther: string | null;
} {
  return {
    interests: interestLabels(profile.interests, resolveLocale(profile.familyLocale)),
    interestOther: profile.interestOther,
  };
}

/**
 * BE-GRD-05: a wrong answer schedules a similar question later: a new `questions` row (origin
 * `bank`, same objective, one level easier) that BE-GRD-07 reuses in the next assessment.
 * Best effort: a failure is logged (ids only) and never fails the submit.
 */
async function scheduleSimilarQuestions(
  api: ApiDeps,
  auth: StudentAuth,
  profile: StudentProfileRow,
  items: readonly ItemRow[],
): Promise<void> {
  const wrong = items.filter((i) => i.graded && !i.graded.correct).slice(0, MAX_SIMILAR_QUESTIONS);
  if (wrong.length === 0) return;
  try {
    const ctx = await withUserContext(api.db, auth.claims, async (tx) => {
      const objectives = await tx
        .selectFrom('learning_objectives as lo')
        .innerJoin('topics as t', 't.id', 'lo.topic_id')
        .innerJoin('subjects as s', 's.id', 't.subject_id')
        .select([
          'lo.id',
          'lo.title',
          'lo.description',
          't.title as topic_title',
          's.code',
          's.name_es',
        ])
        .where(
          'lo.id',
          'in',
          wrong.map((w) => w.objectiveId),
        )
        .execute();
      return objectives;
    });
    const first = ctx[0];
    if (!first) return;
    const generated = await generateAssessmentQuestions(api.ai, {
      familyId: auth.familyId,
      studentId: auth.studentId,
      level: profile.level,
      grade: profile.grade,
      subject: { code: first.code, name: first.name_es },
      topic: { title: first.topic_title },
      objectives: ctx.map((o) => ({ id: o.id, title: o.title, description: o.description })),
      slots: wrong.map((w, slot) => ({
        slot,
        objectiveId: w.objectiveId,
        type: w.type,
        difficulty: nextDifficulty(clampDifficulty(w.difficulty), false),
        similarTo: QuestionBody.parse(w.body).stem,
      })),
      ...interestWording(profile),
    });
    await storeBankQuestions(
      api.db,
      { familyId: auth.familyId, studentId: auth.studentId },
      generated.map((g) => ({
        objectiveId: g.objectiveId,
        question: g.question,
        explanation: g.explanation,
      })),
    );
  } catch {
    api.logger.warn(
      { familyId: auth.familyId, studentId: auth.studentId },
      'similar question generation failed',
    );
  }
}
