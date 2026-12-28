// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { randomUUID } from 'node:crypto';
import { LearningObjective, StudentSubjectList, TopicDetail, TopicList } from '@tutoria/contracts';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createStudent,
  onboardFamily,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';

describe.skipIf(!TEST_DATABASE_URL)('§4 Curriculum: subjects, topics and objectives', () => {
  let h: Harness;
  let fam: OnboardedFamily;
  let other: OnboardedFamily;
  let sofia: string;
  let mateo: string;
  let sofiaToken: string;
  let math: string;
  let spanish: string;
  let science: string;
  let fractions: string;
  let reading: string;
  let objective: string;

  beforeAll(async () => {
    h = await createHarness();
    const suffix = randomUUID().slice(0, 8);
    const rows = await h.db
      .insertInto('subjects')
      .values([
        { code: `math-${suffix}`, name_es: 'Matemáticas', name_en: 'Math' },
        { code: `spanish-${suffix}`, name_es: 'Español', name_en: 'Spanish', is_language: true },
        { code: `science-${suffix}`, name_es: 'Ciencias', name_en: 'Science' },
      ])
      .returning('id')
      .execute();
    [math, spanish, science] = rows.map((r) => r.id) as [string, string, string];
    fam = await onboardFamily(h, 'Curriculo A');
    other = await onboardFamily(h, 'Curriculo B');
    sofia = (await createStudent(h, fam.token, { subjectIds: [math] })).id;
    mateo = (await createStudent(h, fam.token, { displayName: 'Mateo' })).id;
    sofiaToken = (await studentTokenFor(h, fam, sofia)).token;
    const topics = await h.db
      .insertInto('topics')
      .values([
        {
          family_id: fam.familyId,
          student_id: sofia,
          subject_id: math,
          title: 'Fracciones',
          grade: 4,
          source: 'material',
          position: 0,
        },
        {
          family_id: fam.familyId,
          student_id: sofia,
          subject_id: spanish,
          title: 'Comprensión lectora',
          grade: 4,
          source: 'manual',
          position: 0,
        },
        {
          family_id: fam.familyId,
          student_id: mateo,
          subject_id: science,
          title: 'Célula',
          grade: 7,
          source: 'manual',
        },
      ])
      .returning('id')
      .execute();
    [fractions, reading] = topics.map((t) => t.id) as [string, string];
    const objectives = await h.db
      .insertInto('learning_objectives')
      .values([
        { family_id: fam.familyId, topic_id: fractions, title: 'Comparar', position: 1 },
        { family_id: fam.familyId, topic_id: fractions, title: 'Identificar', position: 0 },
      ])
      .returning('id')
      .execute();
    objective = objectives[0]?.id ?? '';
  });

  afterAll(async () => {
    await sql`delete from families where id in (${fam.familyId}, ${other.familyId})`.execute(h.db);
    await sql`delete from subjects where id in (${math}, ${spanish}, ${science})`.execute(h.db);
    await h.close();
  });

  it('GET /v1/students/:id/subjects lists enrolled subjects and subjects with topics', async () => {
    const res = await h.request('GET', `/v1/students/${sofia}/subjects`, { token: fam.token });
    expect(res.status).toBe(200);
    const { subjects } = StudentSubjectList.parse(res.body);
    expect(subjects.map((s) => [s.id, s.enrolled, s.topicCount, s.isLanguage])).toEqual([
      [spanish, false, 1, true],
      [math, true, 1, false],
    ]);
    // The student reads her own; not her sibling's.
    expect(
      (await h.request('GET', `/v1/students/${sofia}/subjects`, { token: sofiaToken })).status,
    ).toBe(200);
    expect(
      (await h.request('GET', `/v1/students/${mateo}/subjects`, { token: sofiaToken })).status,
    ).toBe(404);
    expect(
      (await h.request('GET', `/v1/students/${sofia}/subjects`, { token: other.token })).status,
    ).toBe(404);
  });

  it('GET /v1/students/:id/topics filters by subject', async () => {
    const all = TopicList.parse(
      (await h.request('GET', `/v1/students/${sofia}/topics`, { token: sofiaToken })).body,
    );
    expect(all.topics.map((t) => t.id).sort()).toEqual([fractions, reading].sort());
    const res = await h.request('GET', `/v1/students/${sofia}/topics?subjectId=${math}`, {
      token: fam.token,
    });
    const { topics } = TopicList.parse(res.body);
    expect(topics).toHaveLength(1);
    expect(topics[0]).toMatchObject({ id: fractions, objectiveCount: 2, source: 'material' });
    expect(
      (await h.request('GET', `/v1/students/${sofia}/topics?subjectId=nope`, { token: fam.token }))
        .status,
    ).toBe(400);
  });

  it('GET /v1/topics/:id returns the objectives (pillars) in order', async () => {
    const res = await h.request('GET', `/v1/topics/${fractions}`, { token: sofiaToken });
    expect(res.status).toBe(200);
    const topic = TopicDetail.parse(res.body);
    expect(topic.objectives.map((o) => o.title)).toEqual(['Identificar', 'Comparar']);
    expect((await h.request('GET', `/v1/topics/${fractions}`, { token: other.token })).status).toBe(
      404,
    );
  });

  it('PATCH /v1/topics/:id and /v1/objectives/:id are guardian-only edits', async () => {
    const res = await h.request('PATCH', `/v1/topics/${fractions}`, {
      token: fam.token,
      body: { title: 'Fracciones equivalentes', termLabel: 'II Trimestre' },
    });
    expect(res.status).toBe(200);
    expect(TopicDetail.parse(res.body)).toMatchObject({
      title: 'Fracciones equivalentes',
      termLabel: 'II Trimestre',
    });
    const obj = await h.request('PATCH', `/v1/objectives/${objective}`, {
      token: fam.token,
      body: { title: 'Comparar fracciones', description: null },
    });
    expect(obj.status).toBe(200);
    expect(LearningObjective.parse(obj.body)).toMatchObject({ title: 'Comparar fracciones' });

    expect(
      (
        await h.request('PATCH', `/v1/topics/${fractions}`, {
          token: sofiaToken,
          body: { title: 'x' },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await h.request('PATCH', `/v1/topics/${fractions}`, {
          token: other.token,
          body: { title: 'x' },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await h.request('PATCH', `/v1/objectives/${objective}`, {
          token: other.token,
          body: { title: 'x' },
        })
      ).status,
    ).toBe(404);
    expect(
      (await h.request('PATCH', `/v1/topics/${fractions}`, { token: fam.token, body: {} })).status,
    ).toBe(400);
  });

  it('BE-X-05 reading a student curriculum needs minor_profile', async () => {
    await h.request('POST', '/v1/consents', {
      token: fam.token,
      body: { type: 'minor_profile', studentId: sofia, version: '1.0', granted: false },
    });
    const res = await h.request('GET', `/v1/students/${sofia}/topics`, { token: fam.token });
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({
      error: { code: 'CONSENT_REQUIRED', details: { consent: 'minor_profile' } },
    });
    expect((await h.request('GET', `/v1/topics/${fractions}`, { token: fam.token })).status).toBe(
      403,
    );
    await h.request('POST', '/v1/consents', {
      token: fam.token,
      body: { type: 'minor_profile', studentId: sofia, version: '1.0', granted: true },
    });
    expect((await h.request('GET', `/v1/topics/${fractions}`, { token: fam.token })).status).toBe(
      200,
    );
  });
});
