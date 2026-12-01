// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import {
  ApprovePlanResponse,
  AvailabilityResponse,
  GeneratePlanResponse,
  PlanResponse,
  UpdateStudyTaskResponse,
  type Student,
} from '@tutoria/contracts';
import { localDateOf } from '@tutoria/engine';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runPlanGenerate, runPlanNightly } from '../../jobs/plan-generate.ts';
import { RecordingJobQueue } from '../../lib/jobs.ts';
import {
  createStudent,
  onboardFamily,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';
import { createTestWorker } from '../../testing/worker.ts';

const TZ = 'America/Costa_Rica'; // UTC-6, no DST
// Monday 2027-03-01 06:00 local.
const MONDAY_NOON_UTC = Date.parse('2027-03-01T12:00:00Z');
const WEEKDAYS_16_1730 = [1, 2, 3, 4, 5].map((weekday) => ({
  weekday,
  startTime: '16:00',
  endTime: '17:30',
}));

/** Local minutes of day of an instant in Costa Rica. */
const localMinutes = (iso: string) => {
  const d = new Date(Date.parse(iso) - 6 * 3_600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};

describe.skipIf(!TEST_DATABASE_URL)('M8 planner [BE-PLN-01..06]', () => {
  let h: Harness;
  let jobs: RecordingJobQueue;
  let famA: OnboardedFamily;
  let famB: OnboardedFamily;
  let sofia: Student;
  let sofiaToken: string;
  let topicId: string;
  let examId: string;
  let planId: string;

  beforeAll(async () => {
    jobs = new RecordingJobQueue();
    h = await createHarness({ deps: { jobs } });
    h.clock.now = MONDAY_NOON_UTC;
    await sql`insert into subjects (code, name_es, name_en) values ('math', 'Matemáticas', 'Math')
      on conflict (code) do nothing`.execute(h.db);
    famA = await onboardFamily(h, 'A');
    famB = await onboardFamily(h, 'B');
    sofia = await createStudent(h, famA.token);
    sofiaToken = (await studentTokenFor(h, famA, sofia.id)).token;
    const math = await h.db
      .selectFrom('subjects')
      .select('id')
      .where('code', '=', 'math')
      .executeTakeFirstOrThrow();
    topicId = (
      await h.db
        .insertInto('topics')
        .values({
          family_id: famA.familyId,
          student_id: sofia.id,
          subject_id: math.id,
          title: 'Fracciones',
          grade: 4,
          source: 'manual',
        })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
    await h.db
      .insertInto('learning_objectives')
      .values(
        ['Qué es una fracción', 'Fracciones equivalentes', 'Comparar fracciones'].map(
          (title, i) => ({
            family_id: famA.familyId,
            topic_id: topicId,
            title,
            position: i,
          }),
        ),
      )
      .execute();
  });
  afterAll(async () => {
    await h.close();
  });

  it('BE-PLN-04 PUT availability replaces the slots; overlaps and students are rejected', async () => {
    const res = await h.request('PUT', `/v1/students/${sofia.id}/availability`, {
      token: famA.token,
      body: { slots: WEEKDAYS_16_1730 },
    });
    expect(res.status).toBe(200);
    expect(AvailabilityResponse.parse(res.body).slots).toHaveLength(5);
    const overlap = await h.request('PUT', `/v1/students/${sofia.id}/availability`, {
      token: famA.token,
      body: {
        slots: [
          { weekday: 1, startTime: '16:00', endTime: '17:00' },
          { weekday: 1, startTime: '16:30', endTime: '18:00' },
        ],
      },
    });
    expect(overlap.status).toBe(400);
    const asStudent = await h.request('PUT', `/v1/students/${sofia.id}/availability`, {
      token: sofiaToken,
      body: { slots: [] },
    });
    expect(asStudent.status).toBe(403);
    const read = await h.request('GET', `/v1/students/${sofia.id}/availability`, {
      token: sofiaToken,
    });
    expect(AvailabilityResponse.parse(read.body).slots[0]).toEqual({
      weekday: 1,
      startTime: '16:00',
      endTime: '17:30',
    });
    const other = await h.request('GET', `/v1/students/${sofia.id}/availability`, {
      token: famB.token,
    });
    expect(other.status).toBe(404);
  });

  it('BE-PLN-01 GET plan before any generation returns null', async () => {
    const res = await h.request('GET', `/v1/students/${sofia.id}/plan`, { token: famA.token });
    expect(res.status).toBe(200);
    expect(PlanResponse.parse(res.body).plan).toBeNull();
  });

  it('BE-PLN-03 BE-PLN-04 exam in 3 days: a task every day before it, a mock exam 1-2 days before, all inside availability', async () => {
    const exam = await h.request('POST', '/v1/events', {
      token: famA.token,
      body: {
        type: 'exam',
        title: 'Examen',
        startsAt: '2027-03-04T14:00:00Z', // Thursday 08:00 local
        studentIds: [sofia.id],
        topicIds: [topicId],
      },
    });
    examId = (exam.body as { id: string }).id;
    const res = await h.request('POST', `/v1/students/${sofia.id}/plan/generate`, {
      token: famA.token,
      body: {},
    });
    expect(res.status).toBe(201);
    const { plan } = GeneratePlanResponse.parse(res.body);
    planId = plan.id;
    expect(plan).toMatchObject({ status: 'proposed', weekStart: '2027-03-01' });
    const examTasks = plan.tasks.filter((t) => t.eventId === examId);
    const days = new Set(examTasks.map((t) => localDateOf(t.scheduledFor, TZ)));
    expect([...days].sort()).toEqual(['2027-03-01', '2027-03-02', '2027-03-03']);
    const mock = plan.tasks.filter((t) => t.kind === 'mock_exam');
    expect(mock).toHaveLength(1);
    expect(['2027-03-02', '2027-03-03']).toContain(localDateOf(mock[0]?.scheduledFor ?? '', TZ));
    for (const t of plan.tasks) {
      const start = localMinutes(t.scheduledFor);
      expect(start).toBeGreaterThanOrEqual(16 * 60);
      expect(start + t.durationMinutes).toBeLessThanOrEqual(17 * 60 + 30);
      expect(Date.parse(t.scheduledFor)).toBeGreaterThanOrEqual(h.clock.now);
    }
  });

  it('BE-PLN-01 the student reads their plan; another family cannot', async () => {
    const own = await h.request('GET', `/v1/students/${sofia.id}/plan?week=2027-03-03`, {
      token: sofiaToken,
    });
    expect(PlanResponse.parse(own.body).plan?.id).toBe(planId);
    const other = await h.request('GET', `/v1/students/${sofia.id}/plan`, { token: famB.token });
    expect(other.status).toBe(404);
    const generateAsStudent = await h.request('POST', `/v1/students/${sofia.id}/plan/generate`, {
      token: sofiaToken,
      body: {},
    });
    expect(generateAsStudent.status).toBe(403);
  });

  it('BE-PLN-06 the student marks a task done; a finished task cannot change again', async () => {
    const plan = PlanResponse.parse(
      (await h.request('GET', `/v1/students/${sofia.id}/plan`, { token: sofiaToken })).body,
    ).plan;
    const task = plan?.tasks[0];
    if (!task) throw new Error('no task');
    const res = await h.request('PATCH', `/v1/study-tasks/${task.id}`, {
      token: sofiaToken,
      body: { action: 'done' },
    });
    expect(res.status).toBe(200);
    expect(UpdateStudyTaskResponse.parse(res.body).task).toMatchObject({ status: 'done' });
    const again = await h.request('PATCH', `/v1/study-tasks/${task.id}`, {
      token: sofiaToken,
      body: { action: 'skip' },
    });
    expect(again.status).toBe(409);
  });

  it('BE-PLN-06 moving keeps the task and marks the old slot moved; slots outside availability are rejected', async () => {
    const plan = PlanResponse.parse(
      (await h.request('GET', `/v1/students/${sofia.id}/plan`, { token: famA.token })).body,
    ).plan;
    const task = plan?.tasks.find((t) => t.status === 'pending');
    if (!task) throw new Error('no pending task');
    const outside = await h.request('PATCH', `/v1/study-tasks/${task.id}`, {
      token: famA.token,
      body: { action: 'move', scheduledFor: '2027-03-06T22:00:00Z' }, // Saturday
    });
    expect(outside.status).toBe(400);
    const res = await h.request('PATCH', `/v1/study-tasks/${task.id}`, {
      token: famA.token,
      body: { action: 'move', scheduledFor: '2027-03-05T23:00:00Z' }, // Friday 17:00 local
    });
    expect(res.status).toBe(200);
    const body = UpdateStudyTaskResponse.parse(res.body);
    expect(body.task).toMatchObject({ id: task.id, status: 'moved' });
    expect(body.replacement).toMatchObject({
      status: 'pending',
      kind: task.kind,
      scheduledFor: '2027-03-05T23:00:00.000Z',
    });
    const other = await h.request('PATCH', `/v1/study-tasks/${task.id}`, {
      token: famB.token,
      body: { action: 'done' },
    });
    expect(other.status).toBe(404);
  });

  it('BE-PLN-06 the guardian approves the plan once', async () => {
    const other = await h.request('POST', `/v1/plans/${planId}/approve`, { token: famB.token });
    expect(other.status).toBe(404);
    const res = await h.request('POST', `/v1/plans/${planId}/approve`, { token: famA.token });
    expect(res.status).toBe(200);
    expect(ApprovePlanResponse.parse(res.body).plan).toMatchObject({ status: 'approved' });
    const again = await h.request('POST', `/v1/plans/${planId}/approve`, { token: famA.token });
    expect(again.status).toBe(409);
  });

  it('BE-PLN-05 with an approved plan the job only adds urgent tasks and notifies plan_updated', async () => {
    await h.db
      .insertInto('notification_preferences')
      .values({
        family_id: famA.familyId,
        recipient_profile_id: famA.profileId,
        type: 'plan_updated',
        channel: 'push',
        enabled: true,
      })
      .execute();
    const before = PlanResponse.parse(
      (await h.request('GET', `/v1/students/${sofia.id}/plan`, { token: famA.token })).body,
    ).plan;
    jobs.take();
    const quiz = await h.request('POST', '/v1/events', {
      token: famA.token,
      body: {
        type: 'exam',
        title: 'Quiz',
        startsAt: '2027-03-05T14:00:00Z', // Friday
        studentIds: [sofia.id],
        topicIds: [topicId],
      },
    });
    const quizId = (quiz.body as { id: string }).id;
    const queued = jobs.take('plan.generate');
    expect(queued).toHaveLength(1);
    const w = createTestWorker(h);
    expect(await runPlanGenerate(w.deps, queued[0]?.data)).toBe('urgent_added');
    const after = PlanResponse.parse(
      (await h.request('GET', `/v1/students/${sofia.id}/plan`, { token: famA.token })).body,
    ).plan;
    expect(after?.id).toBe(planId);
    expect(after?.status).toBe('approved');
    const added = after?.tasks.filter((t) => !before?.tasks.some((b) => b.id === t.id)) ?? [];
    expect(added.length).toBeGreaterThan(0);
    expect(added.every((t) => t.eventId === quizId)).toBe(true);
    // No two tasks overlap.
    const live = (after?.tasks ?? []).filter((t) => t.status === 'pending' || t.status === 'done');
    for (const a of live) {
      for (const b of live) {
        if (a.id === b.id) continue;
        const as = Date.parse(a.scheduledFor);
        const bs = Date.parse(b.scheduledFor);
        expect(as + a.durationMinutes * 60_000 <= bs || bs + b.durationMinutes * 60_000 <= as).toBe(
          true,
        );
      }
    }
    const notes = await h.db
      .selectFrom('notifications')
      .select(['type', 'recipient_profile_id', 'recipient_student_id'])
      .where('family_id', '=', famA.familyId)
      .where('type', '=', 'plan_updated')
      .execute();
    // Guardian opted in; the student keeps the default (off).
    expect(notes).toEqual([
      { type: 'plan_updated', recipient_profile_id: famA.profileId, recipient_student_id: null },
    ]);
    // Idempotent: a rerun adds nothing.
    expect(await runPlanGenerate(w.deps, queued[0]?.data)).toBe('unchanged');
  });

  it('BE-PLN-05 without an approved plan the job proposes a new plan and keeps finished tasks', async () => {
    await h.db
      .updateTable('study_plans')
      .set({ status: 'proposed' })
      .where('id', '=', planId)
      .execute();
    const w = createTestWorker(h);
    const outcome = await runPlanGenerate(w.deps, {
      familyId: famA.familyId,
      studentId: sofia.id,
      reason: 'mastery_needs_reinforcement',
    });
    expect(outcome).toBe('created');
    const plan = PlanResponse.parse(
      (await h.request('GET', `/v1/students/${sofia.id}/plan`, { token: famA.token })).body,
    ).plan;
    expect(plan?.id).not.toBe(planId);
    expect(plan?.status).toBe('proposed');
    expect(plan?.tasks.some((t) => t.status === 'done')).toBe(true);
    const old = await h.db
      .selectFrom('study_plans')
      .select('status')
      .where('id', '=', planId)
      .executeTakeFirstOrThrow();
    expect(old.status).toBe('superseded');
  });

  it('BE-PLN-05 the nightly cron queues every student of families at 02:00 local time', async () => {
    const w = createTestWorker(h);
    h.clock.now = Date.parse('2027-03-02T08:10:00Z'); // 02:10 in Costa Rica
    await runPlanNightly(w.deps);
    const mine = w.jobs
      .take('plan.generate')
      .filter((j) => (j.data as { familyId: string }).familyId === famA.familyId);
    expect(mine.map((j) => j.data)).toEqual([
      { familyId: famA.familyId, studentId: sofia.id, reason: 'nightly' },
    ]);
    h.clock.now = Date.parse('2027-03-02T12:00:00Z'); // 06:00 local: nothing for this family
    await runPlanNightly(w.deps);
    expect(
      w.jobs
        .take('plan.generate')
        .filter((j) => (j.data as { familyId: string }).familyId === famA.familyId),
    ).toHaveLength(0);
    h.clock.now = MONDAY_NOON_UTC;
  });
});
