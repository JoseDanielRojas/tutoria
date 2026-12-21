// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { AnswerResponse, Assessment, UploadTicket, type AnswerInput } from '@tutoria/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SECRET_MARKERS } from '../../testing/assessment-ai.ts';
import { correctAnswer, createTopic, deleteSubjects } from '../../testing/curriculum.ts';
import {
  createStudent,
  onboardFamily,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';

const DAY = 86_400_000;

describe.skipIf(!TEST_DATABASE_URL)('BE-GRD-01..07 assessments', () => {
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
    sofia = (await createStudent(h, famA.token)).id;
    mateo = (await createStudent(h, famA.token, { displayName: 'Mateo' })).id;
    sofiaToken = (await studentTokenFor(h, famA, sofia)).token;
    mateoToken = (await studentTokenFor(h, famA, mateo)).token;
  });
  afterAll(async () => {
    await deleteSubjects(h, subjects);
    await h.close();
  });
  beforeEach(() => {
    h.ai.options = {};
  });

  async function topic(objectives = 2, studentId = sofia, familyId = famA.familyId) {
    const t = await createTopic(h, familyId, studentId, objectives);
    subjects.push(t.subjectId);
    return t;
  }

  async function create(body: Record<string, unknown>, token = sofiaToken) {
    return h.request('POST', '/v1/assessments', { token, body: { studentId: sofia, ...body } });
  }

  async function answer(a: Assessment, questionId: string, input: AnswerInput, token = sofiaToken) {
    return h.request('PUT', `/v1/assessments/${a.id}/answers/${questionId}`, {
      token,
      body: { input },
    });
  }

  async function answerAllCorrectly(a: Assessment, token = sofiaToken) {
    for (const item of a.items) {
      const res = await answer(
        a,
        item.question.questionId,
        await correctAnswer(h, item.question.questionId),
        token,
      );
      expect(res.status).toBe(200);
    }
  }

  it('BE-GRD-05 BE-TUT-05 creates a practice assessment: 5-10 mixed items, every pillar, no keys', async () => {
    const t = await topic(2);
    const res = await create({ topicId: t.topicId, mode: 'practice' });
    expect(res.status).toBe(201);
    const a = Assessment.parse(res.body);
    expect(a).toMatchObject({ mode: 'practice', status: 'in_progress', unprepared: true });
    expect(a.items.length).toBeGreaterThanOrEqual(5);
    expect(a.items.length).toBeLessThanOrEqual(10);
    expect(new Set(a.items.map((i) => i.question.objectiveId))).toEqual(new Set(t.objectiveIds));
    expect(new Set(a.items.map((i) => i.question.type)).size).toBeGreaterThan(2);
    expect(a.items.every((i) => i.result === null && i.response === null)).toBe(true);

    // The key never leaves the server: not in the response, not in questions.body.
    const raw = JSON.stringify(res.body);
    for (const marker of SECRET_MARKERS) expect(raw).not.toContain(marker);
    expect(raw).not.toMatch(/answer_key|correctOptionIds|trueFalse|rubric|modelAnswer/);
    const ids = a.items.map((i) => i.question.questionId);
    const keys = await h.db
      .selectFrom('question_keys')
      .select('question_id')
      .where('question_id', 'in', ids)
      .execute();
    expect(keys).toHaveLength(ids.length);
    const bodies = await h.db
      .selectFrom('questions')
      .select('body')
      .where('id', 'in', ids)
      .execute();
    for (const b of bodies) {
      expect(JSON.stringify(b.body)).not.toMatch(/RESPUESTA_SECRETA|RUBRICA_SECRETA|answer_key/);
    }
    // ...and not through the guardian read either.
    const g = await h.request('GET', `/v1/assessments/${a.id}`, { token: famA.token });
    expect(g.status).toBe(200);
    for (const marker of SECRET_MARKERS) expect(JSON.stringify(g.body)).not.toContain(marker);
    expect(h.logs.join('\n')).not.toContain('RESPUESTA_SECRETA');
  });

  it('BE-GRD-05 M01-R05 question generation gets interest labels, not ids', async () => {
    const t = await topic(1);
    const before = h.ai.requests.length;
    const res = await create({ topicId: t.topicId, mode: 'practice' });
    expect(res.status).toBe(201);
    const sent = JSON.stringify(h.ai.requests.slice(before).map((r) => r.messages));
    expect(sent).toContain('Fútbol');
    expect(sent).not.toContain('soccer');
  });

  it('BE-GRD-05 practice returns feedback per answer and updates mastery (BE-GRD-04)', async () => {
    const t = await topic(1);
    const a = Assessment.parse((await create({ topicId: t.topicId, mode: 'practice' })).body);
    const first = a.items[0];
    if (!first) throw new Error('no items');
    const input = await correctAnswer(h, first.question.questionId);
    const res = await answer(a, first.question.questionId, input);
    expect(res.status).toBe(200);
    const body = AnswerResponse.parse(res.body);
    expect(body).toMatchObject({ mode: 'practice', result: { correct: true, score: 1 } });
    // Feedback after answering may explain the right answer.
    expect(body.mode === 'practice' && body.result.feedback).toContain('EXPLICACION_SECRETA');

    const mastery = await h.db
      .selectFrom('mastery')
      .select(['status', 'evidence_count', 'next_review_at'])
      .where('student_id', '=', sofia)
      .where('objective_id', '=', first.question.objectiveId)
      .executeTakeFirstOrThrow();
    expect(mastery).toMatchObject({ status: 'in_progress', evidence_count: 1 });
    expect(mastery.next_review_at).not.toBeNull();
    const events = await h.db
      .selectFrom('mastery_events')
      .select('source')
      .where('objective_id', '=', first.question.objectiveId)
      .execute();
    expect(events.map((e) => e.source)).toEqual(['practice']);

    // Same answer again: idempotent. Another answer: conflict.
    expect((await answer(a, first.question.questionId, input)).body).toEqual(res.body);
    const again = await answer(a, first.question.questionId, { kind: 'choice', optionIds: ['a'] });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({
      error: { code: 'CONFLICT', details: { reason: 'already_answered' } },
    });
  });

  it('BE-GRD-01 BE-GRD-02 BE-GRD-03 grades wrong answers, re-checks math and records misconceptions', async () => {
    const t = await topic(1);
    const a = Assessment.parse((await create({ topicId: t.topicId, mode: 'practice' })).body);
    const byType = new Map(a.items.map((i) => [i.question.type, i.question]));
    const short = byType.get('short_answer');
    const tf = byType.get('true_false_justify');
    const fill = byType.get('fill_blanks');
    if (!short || !tf || !fill) throw new Error('expected short, true/false and fill items');

    const s = AnswerResponse.parse(
      (await answer(a, short.questionId, { kind: 'text', text: '5/8' })).body,
    );
    expect(s).toMatchObject({ result: { correct: false, score: 0 } });
    const equiv = await h.db
      .selectFrom('answers')
      .select(['graded_by'])
      .where('question_id', '=', short.questionId)
      .executeTakeFirstOrThrow();
    expect(equiv.graded_by).toBe('math');

    // Accents ignored outside Spanish orthography (BE-GRD-01).
    const f = AnswerResponse.parse(
      (await answer(a, fill.questionId, { kind: 'fill', blanks: ['NUMERADOR', 'úno'] })).body,
    );
    expect(f).toMatchObject({ result: { correct: true } });

    // LLM-graded justification with a wrong computation (BE-GRD-03).
    const r = AnswerResponse.parse(
      (
        await answer(a, tf.questionId, {
          kind: 'choice',
          optionIds: ['true'],
          justification: 'MAL: sumo arriba y abajo',
        })
      ).body,
    );
    expect(r).toMatchObject({ result: { correct: false } });
    const graded = await h.db
      .selectFrom('answers')
      .select(['graded_by', 'grading'])
      .where('question_id', '=', tf.questionId)
      .executeTakeFirstOrThrow();
    expect(graded.graded_by).toBe('llm');
    expect(JSON.stringify(graded.grading)).toContain('"ok":false');
    const mis = await h.db
      .selectFrom('misconceptions')
      .select(['tag', 'occurrences'])
      .where('student_id', '=', sofia)
      .execute();
    expect(mis.map((m) => m.tag)).toContain('suma_denominadores');

    // Answer kind that does not fit the question.
    const single = byType.get('single_choice');
    if (!single) throw new Error('expected a single choice item');
    const bad = await answer(a, single.questionId, { kind: 'text', text: 'x' });
    expect(bad.status).toBe(400);
  });

  it('BE-GRD-05 mock exam: answers are acknowledged and results stay hidden until submit', async () => {
    const t = await topic(2);
    const a = Assessment.parse((await create({ topicId: t.topicId, mode: 'mock_exam' })).body);
    for (const item of a.items) {
      const res = await answer(a, item.question.questionId, { kind: 'text', text: 'x' }).then(
        async (r) =>
          r.status === 400
            ? answer(a, item.question.questionId, await correctAnswer(h, item.question.questionId))
            : r,
      );
      expect(res.status).toBe(200);
      expect(AnswerResponse.parse(res.body)).toEqual({
        mode: 'mock_exam',
        questionId: item.question.questionId,
        accepted: true,
      });
    }
    for (const token of [sofiaToken, famA.token]) {
      const before = Assessment.parse(
        (await h.request('GET', `/v1/assessments/${a.id}`, { token })).body,
      );
      expect(before.items.every((i) => i.answered && i.result === null)).toBe(true);
      expect(before.score).toBeNull();
      expect(before.pillars).toBeNull();
      expect(JSON.stringify(before)).not.toMatch(/"correct"|"score":\d|feedback/);
    }
    // Graded in the DB, but no mastery evidence before submit.
    const evidence = await h.db
      .selectFrom('mastery_events')
      .select('id')
      .where('objective_id', 'in', t.objectiveIds)
      .execute();
    expect(evidence).toHaveLength(0);

    const sub = await h.request('POST', `/v1/assessments/${a.id}/submit`, { token: sofiaToken });
    expect(sub.status).toBe(200);
    const after = Assessment.parse(sub.body);
    expect(after.status).toBe('graded');
    expect(after.score).not.toBeNull();
    expect(after.items.every((i) => i.result !== null)).toBe(true);
    expect(after.pillars?.map((p) => p.objectiveId).sort()).toEqual([...t.objectiveIds].sort());
    const sources = await h.db
      .selectFrom('mastery_events')
      .select('source')
      .where('objective_id', 'in', t.objectiveIds)
      .execute();
    expect(new Set(sources.map((s) => s.source))).toEqual(new Set(['mock_exam']));

    // Submit is idempotent; answering a closed assessment is a conflict.
    const again = await h.request('POST', `/v1/assessments/${a.id}/submit`, { token: sofiaToken });
    expect(Assessment.parse(again.body).submittedAt).toBe(after.submittedAt);
    const first = a.items[0];
    if (!first) throw new Error('no items');
    const late = await answer(a, first.question.questionId, { kind: 'choice', optionIds: ['c'] });
    expect(late.status).toBe(409);
  });

  it('BE-ENG-02 BE-ENG-05 mastered after 2 results ≥ 80% on dates ≥ 2 days apart', async () => {
    const t = await topic(1);
    const objective = t.objectiveIds[0] ?? '';
    const run = async () => {
      // Student tokens live 15 min: get a fresh one after moving the clock.
      const token = (await studentTokenFor(h, famA, sofia)).token;
      const created = await create({ topicId: t.topicId, mode: 'practice' }, token);
      if (created.status !== 201) throw new Error(JSON.stringify(created.body));
      const a = Assessment.parse(created.body);
      await answerAllCorrectly(a, token);
      const res = await h.request('POST', `/v1/assessments/${a.id}/submit`, { token });
      expect(res.status).toBe(200);
      return Assessment.parse(res.body);
    };
    const statusNow = async () =>
      (
        await h.db
          .selectFrom('mastery')
          .select('status')
          .where('student_id', '=', sofia)
          .where('objective_id', '=', objective)
          .executeTakeFirstOrThrow()
      ).status;

    const start = h.clock.now;
    try {
      const first = await run();
      expect(first.pillars?.[0]).toMatchObject({ result: 1, masteryStatus: 'in_progress' });
      h.clock.now = start + DAY;
      await run();
      expect(await statusNow()).toBe('in_progress');
      h.clock.now = start + 2 * DAY;
      const third = await run();
      expect(third.pillars?.[0]?.masteryStatus).toBe('mastered');
      expect(await statusNow()).toBe('mastered');
    } finally {
      h.clock.now = start;
    }
    const achievements = await h.db
      .selectFrom('achievements')
      .select(['kind', 'objective_id', 'topic_id'])
      .where('student_id', '=', sofia)
      .where((eb) => eb.or([eb('objective_id', '=', objective), eb('topic_id', '=', t.topicId)]))
      .execute();
    expect(achievements.map((x) => x.kind).sort()).toEqual([
      'objective_mastered',
      'topic_mastered',
    ]);
    const notes = await h.db
      .selectFrom('notifications')
      .select(['type', 'recipient_profile_id', 'body'])
      .where('family_id', '=', famA.familyId)
      .where('type', '=', 'achievement')
      .execute();
    expect(notes.length).toBeGreaterThanOrEqual(2);
    expect(notes.every((n) => n.recipient_profile_id === famA.profileId)).toBe(true);
    expect(JSON.stringify(notes)).not.toContain('Sofía');
  });

  it('BE-GRD-03 grades a photo answer from an upload id with a short-lived signed URL', async () => {
    const t = await topic(1);
    const a = Assessment.parse((await create({ topicId: t.topicId, mode: 'practice' })).body);
    const short = a.items.find((i) => i.question.type === 'short_answer')?.question;
    if (!short) throw new Error('no short answer item');
    expect(short.allowPhoto).toBe(true);
    // BE-ING-01: the photo goes through POST /v1/uploads (purpose answer_photo).
    const ticket = await h.request('POST', '/v1/uploads', {
      token: sofiaToken,
      body: { purpose: 'answer_photo', contentType: 'image/jpeg', sizeBytes: 1000 },
    });
    expect(ticket.status).toBe(201);
    const { uploadId } = UploadTicket.parse(ticket.body);
    const missing = await answer(a, short.questionId, { kind: 'photo', uploadId });
    expect(missing.status).toBe(400);
    const path = `answers/${famA.familyId}/${uploadId}.jpg`;
    h.storage.put(path, new Uint8Array(1000), 'image/jpeg');
    const res = await answer(a, short.questionId, { kind: 'photo', uploadId });
    expect(res.status).toBe(200);
    expect(AnswerResponse.parse(res.body)).toMatchObject({ result: { correct: true } });
    expect(h.storage.signedReads.at(-1)?.expiresInSeconds).toBeLessThanOrEqual(600);
    const row = await h.db
      .selectFrom('answers')
      .select(['photo_path', 'graded_by'])
      .where('question_id', '=', short.questionId)
      .executeTakeFirstOrThrow();
    expect(row).toMatchObject({
      graded_by: 'llm',
      photo_path: path,
    });
    const lastGrade = h.ai.requests.at(-1);
    expect(JSON.stringify(lastGrade?.messages)).toContain('"type":"image"');
  });

  it('BE-GRD-05 BE-GRD-07 a wrong answer schedules a similar bank question that the next assessment reuses', async () => {
    const t = await topic(1);
    const a = Assessment.parse((await create({ topicId: t.topicId, mode: 'practice' })).body);
    const short = a.items.find((i) => i.question.type === 'short_answer')?.question;
    if (!short) throw new Error('no short answer item');
    await answer(a, short.questionId, { kind: 'text', text: '1/8' });
    await h.request('POST', `/v1/assessments/${a.id}/submit`, { token: sofiaToken });
    const bank = await h.db
      .selectFrom('questions')
      .select(['id', 'difficulty'])
      .where('objective_id', '=', t.objectiveIds[0] ?? '')
      .where('origin', '=', 'bank')
      .execute();
    expect(bank).toHaveLength(1);
    const next = Assessment.parse((await create({ topicId: t.topicId, mode: 'practice' })).body);
    expect(next.items.map((i) => i.question.questionId)).toContain(bank[0]?.id);
  });

  it('BE-GRD-06 mock exam for a calendar exam covers the event topics', async () => {
    const t1 = await topic(1);
    const t2 = await topic(1);
    const other = await topic(1);
    const event = await h.db
      .insertInto('school_events')
      .values({
        family_id: famA.familyId,
        source: 'manual',
        type: 'exam',
        title: 'Examen',
        starts_at: new Date(h.clock.now + 5 * DAY),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await h.db
      .insertInto('school_event_students')
      .values({ event_id: event.id, student_id: sofia, family_id: famA.familyId })
      .execute();
    await h.db
      .insertInto('school_event_topics')
      .values([
        { event_id: event.id, topic_id: t1.topicId, family_id: famA.familyId },
        { event_id: event.id, topic_id: t2.topicId, family_id: famA.familyId },
      ])
      .execute();
    const res = await create({ topicId: t1.topicId, mode: 'mock_exam', eventId: event.id });
    expect(res.status).toBe(201);
    const a = Assessment.parse(res.body);
    expect(a.eventId).toBe(event.id);
    expect(new Set(a.items.map((i) => i.question.objectiveId))).toEqual(
      new Set([...t1.objectiveIds, ...t2.objectiveIds]),
    );
    const wrong = await create({ topicId: other.topicId, mode: 'mock_exam', eventId: event.id });
    expect(wrong.status).toBe(400);
  });

  it('BE-GRD-05 a mock exam timer rejects late answers', async () => {
    const t = await topic(1);
    const a = Assessment.parse(
      (await create({ topicId: t.topicId, mode: 'mock_exam', timeLimitSeconds: 60 })).body,
    );
    expect(a.deadlineAt).not.toBeNull();
    const first = a.items[0];
    if (!first) throw new Error('no items');
    const start = h.clock.now;
    h.clock.now = start + 5 * 60_000;
    try {
      const res = await answer(
        a,
        first.question.questionId,
        await correctAnswer(h, first.question.questionId),
      );
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ error: { details: { reason: 'time_expired' } } });
    } finally {
      h.clock.now = start;
    }
  });

  it('BE-GRD-05 incomplete generation is AI_UNAVAILABLE and stores nothing', async () => {
    const t = await topic(2);
    h.ai.options = { dropSlots: [0, 2, 4] };
    const res = await create({ topicId: t.topicId, mode: 'practice' });
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ error: { code: 'AI_UNAVAILABLE' } });
    const rows = await h.db
      .selectFrom('assessments')
      .select('id')
      .where('topic_id', '=', t.topicId)
      .execute();
    expect(rows).toHaveLength(0);
  });

  it('BE-X-05 DB-01 access: roles, siblings, other families and consents', async () => {
    const t = await topic(1);
    const a = Assessment.parse((await create({ topicId: t.topicId, mode: 'practice' })).body);
    // Guardian cannot create or answer (S only).
    expect((await create({ topicId: t.topicId, mode: 'practice' }, famA.token)).status).toBe(403);
    const first = a.items[0];
    if (!first) throw new Error('no items');
    expect(
      (await answer(a, first.question.questionId, { kind: 'choice', optionIds: ['a'] }, famA.token))
        .status,
    ).toBe(403);
    // Sibling and other family: not found.
    expect((await h.request('GET', `/v1/assessments/${a.id}`, { token: mateoToken })).status).toBe(
      404,
    );
    expect((await h.request('GET', `/v1/assessments/${a.id}`, { token: famB.token })).status).toBe(
      404,
    );
    expect(
      (await answer(a, first.question.questionId, { kind: 'choice', optionIds: ['a'] }, mateoToken))
        .status,
    ).toBe(404);
    expect((await create({ topicId: t.topicId, mode: 'practice' }, mateoToken)).status).toBe(404);
    const mateoTopic = await topic(1, mateo);
    expect(
      (
        await h.request('POST', '/v1/assessments', {
          token: sofiaToken,
          body: { studentId: sofia, topicId: mateoTopic.topicId, mode: 'practice' },
        })
      ).status,
    ).toBe(404);
    // Consent: no ai_processing → CONSENT_REQUIRED.
    const noAi = await createStudent(h, famB.token, {
      displayName: 'Lu',
      consents: [{ type: 'minor_profile', version: '1.0', granted: true }],
    });
    const luTopic = await topic(1, noAi.id, famB.familyId);
    const luToken = (await studentTokenFor(h, famB, noAi.id)).token;
    const denied = await h.request('POST', '/v1/assessments', {
      token: luToken,
      body: { studentId: noAi.id, topicId: luTopic.topicId, mode: 'practice' },
    });
    expect(denied.status).toBe(403);
    expect(denied.body).toMatchObject({
      error: { code: 'CONSENT_REQUIRED', details: { consent: 'ai_processing' } },
    });
  });
});
