// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import {
  AlertsResponse,
  Assessment,
  MasteryHistoryResponse,
  MasteryResponse,
  ProgressResponse,
} from '@tutoria/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { correctAnswer, createTopic, deleteSubjects } from '../../testing/curriculum.ts';
import {
  createStudent,
  onboardFamily,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';

const DAY = 86_400_000;

describe.skipIf(!TEST_DATABASE_URL)('BE-ENG-01..05 DB-22 progress and mastery views', () => {
  let h: Harness;
  let famA: OnboardedFamily;
  let famB: OnboardedFamily;
  let sofia: string;
  let mateo: string;
  let sofiaToken: string;
  let mateoToken: string;
  const subjects: string[] = [];

  beforeAll(async () => {
    h = await createHarness();
    famA = await onboardFamily(h, 'A');
    famB = await onboardFamily(h, 'B');
    sofia = (await createStudent(h, famA.token, { weeklyGoalMinutes: 90 })).id;
    mateo = (await createStudent(h, famA.token, { displayName: 'Mateo' })).id;
    sofiaToken = (await studentTokenFor(h, famA, sofia)).token;
    mateoToken = (await studentTokenFor(h, famA, mateo)).token;
  });
  afterAll(async () => {
    await deleteSubjects(h, subjects);
    await h.close();
  });

  const get = (path: string, token: string) => h.request('GET', path, { token });

  it('BE-ENG-04 DB-22 progress, mastery and history after a practice assessment', async () => {
    const t = await createTopic(h, famA.familyId, sofia, 2);
    subjects.push(t.subjectId);
    // Yesterday's tutoring session: counts for the streak.
    await h.db
      .insertInto('tutoring_sessions')
      .values({
        family_id: famA.familyId,
        student_id: sofia,
        topic_id: t.topicId,
        status: 'completed',
        started_at: new Date(h.clock.now - DAY),
        last_activity_at: new Date(h.clock.now - DAY + 20 * 60_000),
        ended_at: new Date(h.clock.now - DAY + 20 * 60_000),
      })
      .execute();
    const created = await h.request('POST', '/v1/assessments', {
      token: sofiaToken,
      body: { studentId: sofia, topicId: t.topicId, mode: 'practice' },
    });
    const a = Assessment.parse(created.body);
    for (const item of a.items) {
      await h.request('PUT', `/v1/assessments/${a.id}/answers/${item.question.questionId}`, {
        token: sofiaToken,
        body: { input: await correctAnswer(h, item.question.questionId) },
      });
    }
    await h.request('POST', `/v1/assessments/${a.id}/submit`, { token: sofiaToken });

    for (const token of [famA.token, sofiaToken]) {
      const p = ProgressResponse.parse((await get(`/v1/students/${sofia}/progress`, token)).body);
      const subject = p.subjects.find((s) => s.subjectId === t.subjectId);
      expect(subject).toMatchObject({
        objectivesTotal: 2,
        objectivesAssessed: 2,
        objectivesMastered: 0,
      });
      expect(p.streakDays).toBeGreaterThanOrEqual(2);
      expect(p.weeklyGoalMinutes).toBe(90);
      expect(p.weekStart).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }

    const m = MasteryResponse.parse(
      (await get(`/v1/students/${sofia}/mastery?subjectId=${t.subjectId}`, sofiaToken)).body,
    );
    expect(m.objectives.map((o) => o.objectiveId).sort()).toEqual([...t.objectiveIds].sort());
    expect(m.objectives.every((o) => o.status === 'in_progress' && o.assessed)).toBe(true);
    expect(m.objectives.every((o) => o.nextReviewAt !== null)).toBe(true);

    const objective = t.objectiveIds[0] ?? '';
    const hist = MasteryHistoryResponse.parse(
      (await get(`/v1/students/${sofia}/mastery-history?objectiveId=${objective}`, famA.token))
        .body,
    );
    expect(hist.events.length).toBeGreaterThan(0);
    expect(hist.events.every((e) => e.objectiveId === objective)).toBe(true);
    const times = hist.events.map((e) => Date.parse(e.at));
    expect([...times].sort((x, y) => x - y)).toEqual(times);
  });

  it('BE-ENG-02 alerts: pillars to reinforce, weak topics and upcoming exams', async () => {
    const t = await createTopic(h, famA.familyId, sofia, 2);
    subjects.push(t.subjectId);
    const weak = t.objectiveIds[0] ?? '';
    await h.db
      .insertInto('mastery')
      .values({
        student_id: sofia,
        objective_id: weak,
        family_id: famA.familyId,
        score: 20,
        status: 'needs_reinforcement',
        evidence_count: 3,
      })
      .execute();
    const exam = await h.db
      .insertInto('school_events')
      .values({
        family_id: famA.familyId,
        source: 'manual',
        type: 'exam',
        title: 'Examen de ciencias',
        starts_at: new Date(h.clock.now + 3 * DAY),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await h.db
      .insertInto('school_event_students')
      .values({ event_id: exam.id, student_id: sofia, family_id: famA.familyId })
      .execute();
    await h.db
      .insertInto('school_event_topics')
      .values({ event_id: exam.id, topic_id: t.topicId, family_id: famA.familyId })
      .execute();

    const res = await get(`/v1/students/${sofia}/alerts`, famA.token);
    expect(res.status).toBe(200);
    const alerts = AlertsResponse.parse(res.body);
    expect(alerts.pillarsToReinforce.map((p) => p.objectiveId)).toContain(weak);
    expect(alerts.weakTopics.map((w) => w.topicId)).toContain(t.topicId);
    const upcoming = alerts.upcomingExams.find((e) => e.eventId === exam.id);
    expect(upcoming?.topics).toEqual([
      { topicId: t.topicId, title: 'Fracciones', averageScore: 10, mastered: false },
    ]);
  });

  it('DB-01 access: student self only, guardian of the family only, alerts guardian only', async () => {
    expect((await get(`/v1/students/${sofia}/progress`, mateoToken)).status).toBe(404);
    expect((await get(`/v1/students/${sofia}/mastery`, famB.token)).status).toBe(404);
    expect((await get(`/v1/students/${sofia}/mastery-history`, famB.token)).status).toBe(404);
    expect((await get(`/v1/students/${sofia}/alerts`, famB.token)).status).toBe(404);
    expect((await get(`/v1/students/${sofia}/alerts`, sofiaToken)).status).toBe(403);
    expect((await get(`/v1/students/${mateo}/progress`, mateoToken)).status).toBe(200);
    expect((await get(`/v1/students/${sofia}/mastery?subjectId=nope`, famA.token)).status).toBe(
      400,
    );
  });
});
