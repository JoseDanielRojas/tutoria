// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { ConversationList, Transcript } from '@tutoria/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTopic, deleteSubjects } from '../../testing/curriculum.ts';
import {
  createStudent,
  onboardFamily,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';

const LLM_SECRET = 'LLM_CONTENT_SERVER_ONLY';

describe.skipIf(!TEST_DATABASE_URL)('BE-SAF-05 DB-33 guardian conversation views', () => {
  let h: Harness;
  let famA: OnboardedFamily;
  let famB: OnboardedFamily;
  let sofia: string;
  let sessionId: string;
  const subjects: string[] = [];

  beforeAll(async () => {
    h = await createHarness();
    famA = await onboardFamily(h, 'A');
    famB = await onboardFamily(h, 'B');
    sofia = (await createStudent(h, famA.token)).id;
    const t = await createTopic(h, famA.familyId, sofia, 1);
    subjects.push(t.subjectId);
    const session = await h.db
      .insertInto('tutoring_sessions')
      .values({
        family_id: famA.familyId,
        student_id: sofia,
        topic_id: t.topicId,
        status: 'completed',
        summary: 'Repasamos fracciones.',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    sessionId = session.id;
    await h.db
      .insertInto('session_messages')
      .values([
        {
          family_id: famA.familyId,
          session_id: sessionId,
          seq: 1,
          role: 'student',
          content: 'Hola',
        },
        {
          family_id: famA.familyId,
          session_id: sessionId,
          seq: 2,
          role: 'tutor',
          content: '¡Hola! ¿Qué es una fracción?',
          ui_components: JSON.stringify([{ type: 'question', questionId: 'q1', stem: '¿?' }]),
          llm_content: JSON.stringify([{ type: 'text', text: LLM_SECRET }]),
        },
      ])
      .execute();
  });
  afterAll(async () => {
    await deleteSubjects(h, subjects);
    await h.close();
  });

  const audits = (action: string) =>
    h.db
      .selectFrom('audit_log')
      .select(['actor_id', 'actor_role', 'family_id', 'entity_id', 'metadata'])
      .where('family_id', 'in', [famA.familyId, famB.familyId])
      .where('action', '=', action)
      .execute();

  it('BE-SAF-05 DB-33 lists the child conversations and writes audit_log', async () => {
    const res = await h.request('GET', `/v1/students/${sofia}/conversations`, {
      token: famA.token,
    });
    expect(res.status).toBe(200);
    const list = ConversationList.parse(res.body);
    expect(list.conversations).toHaveLength(1);
    expect(list.conversations[0]).toMatchObject({
      sessionId,
      messageCount: 2,
      summary: 'Repasamos fracciones.',
      status: 'completed',
    });
    const rows = await audits('read.conversations');
    expect(rows).toEqual([
      {
        actor_id: famA.profileId,
        actor_role: 'guardian',
        family_id: famA.familyId,
        entity_id: sofia,
        metadata: { studentId: sofia },
      },
    ]);
  });

  it('BE-SAF-05 DB-15 DB-33 transcript has every message, never llm_content, and is audited', async () => {
    const res = await h.request('GET', `/v1/sessions/${sessionId}/transcript`, {
      token: famA.token,
    });
    expect(res.status).toBe(200);
    const t = Transcript.parse(res.body);
    expect(t.messages.map((m) => [m.seq, m.role])).toEqual([
      [1, 'student'],
      [2, 'tutor'],
    ]);
    expect(t.messages[1]?.uiComponents).toHaveLength(1);
    expect(JSON.stringify(res.body)).not.toContain(LLM_SECRET);
    expect(JSON.stringify(res.body)).not.toContain('llm');
    expect(h.logs.join('\n')).not.toContain('¿Qué es una fracción?');
    const rows = await audits('read.transcript');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actor_id: famA.profileId, entity_id: sessionId });
  });

  it('BE-SAF-05 students cannot use guardian views; other families get 404 and no audit row', async () => {
    const student = (await studentTokenFor(h, famA, sofia)).token;
    expect(
      (await h.request('GET', `/v1/students/${sofia}/conversations`, { token: student })).status,
    ).toBe(403);
    expect(
      (await h.request('GET', `/v1/sessions/${sessionId}/transcript`, { token: student })).status,
    ).toBe(403);
    expect(
      (await h.request('GET', `/v1/students/${sofia}/conversations`, { token: famB.token })).status,
    ).toBe(404);
    expect(
      (await h.request('GET', `/v1/sessions/${sessionId}/transcript`, { token: famB.token }))
        .status,
    ).toBe(404);
    const famBRows = await h.db
      .selectFrom('audit_log')
      .select('id')
      .where('family_id', '=', famB.familyId)
      .execute();
    expect(famBRows).toHaveLength(0);
  });
});
