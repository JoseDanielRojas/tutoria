// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { randomUUID } from 'node:crypto';
import { TransportError } from '@tutoria/ai';
import { SessionState, TutorEvent, type UiQuestion } from '@tutoria/contracts';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createStudent,
  onboardFamily,
  studentTokenFor,
  type OnboardedFamily,
} from '../../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../../testing/harness.ts';
import { ask, structured, TutorTestTransport, tutorReply } from '../../testing/tutor-ai.ts';

interface Sse {
  status: number;
  headers: Headers;
  events: TutorEvent[];
  body: unknown;
}

function parseSse(text: string): TutorEvent[] {
  return text
    .split('\n\n')
    .filter((chunk) => chunk.trim() !== '')
    .map((chunk) => {
      const lines = chunk.split('\n');
      const event = lines
        .find((l) => l.startsWith('event:'))
        ?.slice(6)
        .trim();
      const data = lines
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trimStart())
        .join('\n');
      return TutorEvent.parse({ event, data: JSON.parse(data) as unknown });
    });
}

const of = <N extends TutorEvent['event']>(events: TutorEvent[], name: N) =>
  events.filter((e): e is Extract<TutorEvent, { event: N }> => e.event === name);

const questionOf = (events: TutorEvent[]): UiQuestion | undefined => {
  for (const e of of(events, 'ui.component')) if (e.data.kind === 'question') return e.data;
  return undefined;
};

const textOf = (events: TutorEvent[]): string =>
  of(events, 'message.delta')
    .map((e) => e.data.text)
    .join('');

describe.skipIf(!TEST_DATABASE_URL)('§6 tutoring sessions', () => {
  let h: Harness;
  let ai: TutorTestTransport;
  let fam: OnboardedFamily;
  let subjectId: string;

  async function turn(
    token: string,
    sessionId: string,
    input: unknown,
    clientTurnId = randomUUID(),
  ): Promise<Sse> {
    const res = await h.app.request(`/v1/sessions/${sessionId}/turns`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ clientTurnId, input }),
    });
    const text = await res.text();
    const isSse = res.headers.get('content-type')?.startsWith('text/event-stream') ?? false;
    return {
      status: res.status,
      headers: res.headers,
      events: isSse ? parseSse(text) : [],
      body: isSse || text === '' ? null : (JSON.parse(text) as unknown),
    };
  }

  /** A student with a topic of `objectives` pillars and a student token. */
  async function learner(objectives: string[], family = fam) {
    const student = await createStudent(h, family.token, { displayName: 'Sofía' });
    const topic = await h.db
      .insertInto('topics')
      .values({
        family_id: family.familyId,
        student_id: student.id,
        subject_id: subjectId,
        title: 'Fracciones',
        grade: 4,
        source: 'manual',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const objectiveIds: string[] = [];
    for (const [position, title] of objectives.entries()) {
      const o = await h.db
        .insertInto('learning_objectives')
        .values({ family_id: family.familyId, topic_id: topic.id, title, position })
        .returning('id')
        .executeTakeFirstOrThrow();
      objectiveIds.push(o.id);
    }
    const { token } = await studentTokenFor(h, family, student.id);
    return { studentId: student.id, topicId: topic.id, objectiveIds, token };
  }

  async function openSession(token: string, studentId: string, topicId: string) {
    const res = await h.request('POST', '/v1/sessions', { token, body: { studentId, topicId } });
    return {
      status: res.status,
      state: res.status < 300 ? SessionState.parse(res.body) : null,
      body: res.body,
    };
  }

  beforeAll(async () => {
    ai = new TutorTestTransport();
    h = await createHarness({ transport: ai });
    fam = await onboardFamily(h, 'Tutor');
    const subject = await h.db
      .insertInto('subjects')
      .values({ code: `math-${randomUUID()}`, name_es: 'Matemáticas', name_en: 'Math' })
      .returning('id')
      .executeTakeFirstOrThrow();
    subjectId = subject.id;
  });
  afterAll(async () => {
    await h.close();
    // Families cascade; the subject is global.
  });

  it('BE-TUT-01..05 BE-ENG-10 BE-ENG-14 BE-ENG-15 M01-R05 a full pillar flow from diagnose to understood', async () => {
    const s = await learner(['Sumar fracciones con igual denominador']);
    const opened = await openSession(s.token, s.studentId, s.topicId);
    expect(opened.status).toBe(201);
    const sessionId = opened.state?.session.id ?? '';
    expect(opened.state?.pillars).toEqual([
      expect.objectContaining({
        objectiveId: s.objectiveIds[0],
        status: 'pending',
        step: 'diagnose',
      }),
    ]);

    // 1. start → diagnose question (single choice).
    ai.push(
      'tutor',
      tutorReply('¡Hola, Sofía! Empecemos con una pregunta.', [
        ask({
          type: 'single_choice',
          stem: '¿Cuánto es 1/4 + 2/4?',
          options: [
            { id: 'a', text: '3/4' },
            { id: 'b', text: '3/8' },
          ],
          answer_key: { correctOptionIds: ['a'] },
          difficulty: 1,
        }),
      ]),
    );
    const t1 = await turn(s.token, sessionId, { kind: 'start' });
    expect(t1.status).toBe(200);
    // M01-R05: the tutor context carries the interest label, not the id.
    const tutorRequest = JSON.stringify(ai.callsOf('tutor')[0]);
    expect(tutorRequest).toContain('Interests: Fútbol');
    expect(tutorRequest).not.toContain('soccer');
    expect(t1.events[0]?.event).toBe('turn.accepted');
    expect(of(t1.events, 'pillar.updated')[0]?.data).toMatchObject({
      status: 'in_progress',
      step: 'diagnose',
    });
    expect(textOf(t1.events)).toBe('¡Hola, Sofía! Empecemos con una pregunta.');
    const q1 = questionOf(t1.events);
    expect(q1).toMatchObject({ type: 'single_choice', difficulty: 1 });
    // BE-TUT-05: the event payload carries no key.
    expect(JSON.stringify(t1.events)).not.toMatch(/correctOptionIds|answer_key/);
    expect(of(t1.events, 'ui.component').map((e) => e.data.kind)).toEqual([
      'question',
      'pillar_progress',
    ]);
    expect(t1.events.at(-1)).toEqual({
      event: 'turn.completed',
      data: {
        turnId: t1.events[0]?.event === 'turn.accepted' ? t1.events[0].data.turnId : '',
        sessionStatus: 'active',
        pendingQuestionId: q1?.questionId,
      },
    });
    const key = await h.db
      .selectFrom('question_keys')
      .select('answer_key')
      .where('question_id', '=', q1?.questionId ?? '')
      .executeTakeFirstOrThrow();
    expect(key.answer_key).toEqual({ correctOptionIds: ['a'] });
    // The directive went to the model as a mid-conversation system message.
    const firstReq = ai.callsOf('tutor')[0];
    expect(JSON.stringify(firstReq?.messages)).toContain('step: diagnose');

    // 2. correct diagnose → verify, one level harder (BE-ENG-10); the model asks a short answer.
    ai.push(
      'tutor',
      tutorReply('¡Excelente! Ahora explicame con un número.', [
        ask({
          type: 'short_answer',
          stem: '¿Cuánto es 1/2 + 1/4?',
          answer_key: { value: '3/4' },
          difficulty: 1,
        }),
      ]),
    );
    const t2 = await turn(s.token, sessionId, {
      kind: 'choice',
      questionId: q1?.questionId,
      optionIds: ['a'],
    });
    expect(of(t2.events, 'grading.result')[0]?.data).toMatchObject({
      questionId: q1?.questionId,
      correct: true,
      score: 1,
    });
    expect(of(t2.events, 'pillar.updated').map((e) => e.data.step)).toEqual(['verify']);
    const q2 = questionOf(t2.events);
    expect(q2).toMatchObject({ type: 'short_answer', difficulty: 2 }); // engine difficulty wins

    // 3. typed math answer graded by mathjs → guided practice.
    ai.push(
      'tutor',
      tutorReply('Muy bien. Practiquemos.', [
        ask({
          type: 'fill_blanks',
          stem: '1/3 + 1/3 = ___',
          blanks: 1,
          answer_key: { blanks: ['2/3'] },
          difficulty: 1,
        }),
      ]),
    );
    const t3 = await turn(s.token, sessionId, { kind: 'text', text: '0,75', via: 'keyboard' });
    expect(of(t3.events, 'grading.result')[0]?.data).toMatchObject({ correct: true });
    expect(ai.callsOf('grade')).toHaveLength(0); // never the model alone for arithmetic
    expect(ai.callsOf('safety')).toHaveLength(1); // free text is pre-screened (BE-SAF-01)
    const q3 = questionOf(t3.events);

    // 4. guided practice → independent practice.
    ai.push(
      'tutor',
      tutorReply('¡Ahora vos solita!', [
        ask({
          type: 'ordering',
          stem: 'Ordená de menor a mayor',
          items: [
            { id: 'x', text: '1/4' },
            { id: 'y', text: '2/4' },
          ],
          answer_key: { order: ['x', 'y'] },
          difficulty: 1,
        }),
      ]),
    );
    const t4 = await turn(s.token, sessionId, {
      kind: 'fill',
      questionId: q3?.questionId,
      blanks: ['2/3'],
    });
    expect(of(t4.events, 'pillar.updated').map((e) => e.data.step)).toEqual([
      'independent_practice',
    ]);
    const q4 = questionOf(t4.events);

    // 5. independent practice correct → understood, all pillars done → summary (BE-ENG-15).
    ai.push('tutor', tutorReply('¡Lo lograste! Hoy aprendiste a sumar fracciones.'));
    const t5 = await turn(s.token, sessionId, {
      kind: 'order',
      questionId: q4?.questionId,
      itemIds: ['x', 'y'],
    });
    expect(of(t5.events, 'pillar.updated').at(-1)?.data).toMatchObject({
      status: 'understood',
      step: 'done',
    });
    const kinds = of(t5.events, 'ui.component').map((e) => e.data);
    expect(kinds).toEqual([
      expect.objectContaining({
        kind: 'session_summary',
        ideas: ['Sumar fracciones con igual denominador'],
      }),
      { kind: 'assessment_ready', topicId: s.topicId, unprepared: false },
    ]);
    expect(t5.events.at(-1)).toMatchObject({
      event: 'turn.completed',
      data: { sessionStatus: 'completed' },
    });
    expect(JSON.stringify(ai.callsOf('tutor').at(-1)?.messages)).toContain('step: summary');

    // Persisted: session, pillars, mastery evidence (BE-ENG-14), mastery event, summary job.
    const session = await h.db
      .selectFrom('tutoring_sessions')
      .select(['status', 'ended_at'])
      .where('id', '=', sessionId)
      .executeTakeFirstOrThrow();
    expect(session.status).toBe('completed');
    expect(session.ended_at).not.toBeNull();
    const pillar = await h.db
      .selectFrom('session_pillars')
      .select(['status', 'current_step'])
      .where('session_id', '=', sessionId)
      .executeTakeFirstOrThrow();
    expect(pillar).toEqual({ status: 'understood', current_step: 'done' });
    const mastery = await h.db
      .selectFrom('mastery')
      .select(['status', 'seen_in_session', 'evidence_count'])
      .where('objective_id', '=', s.objectiveIds[0] ?? '')
      .executeTakeFirstOrThrow();
    expect(mastery).toEqual({ status: 'in_progress', seen_in_session: true, evidence_count: 1 });
    const events = await h.db
      .selectFrom('mastery_events')
      .innerJoin('answers', 'answers.id', 'mastery_events.source_id')
      .select(['mastery_events.source', 'answers.question_id'])
      .where('mastery_events.objective_id', '=', s.objectiveIds[0] ?? '')
      .execute();
    expect(events).toEqual([{ source: 'session_check', question_id: q4?.questionId }]);
    expect(h.jobs.sent).toContainEqual({
      queue: 'session.summarize',
      data: { familyId: fam.familyId, sessionId },
      singletonKey: sessionId,
    });
    const usage = await h.db
      .selectFrom('ai_usage')
      .select(sql<number>`count(*)::int`.as('n'))
      .where('family_id', '=', fam.familyId)
      .executeTakeFirstOrThrow();
    expect(usage.n).toBeGreaterThanOrEqual(6); // 5 tutor turns + 1 safety screen

    // A completed session takes no more turns.
    const after = await turn(s.token, sessionId, { kind: 'start' });
    expect(after.status).toBe(409);
    expect(after.body).toMatchObject({
      error: { code: 'CONFLICT', details: { reason: 'session_not_active' } },
    });
  });

  it('BE-TUT-03 BE-TUT-04 resume: POST /v1/sessions returns the open session; GET has the pending question', async () => {
    const s = await learner(['Restar fracciones', 'Fracciones equivalentes']);
    const first = await openSession(s.token, s.studentId, s.topicId);
    const sessionId = first.state?.session.id ?? '';
    ai.push(
      'tutor',
      tutorReply('Hola. Una pregunta:', [
        ask({
          type: 'short_answer',
          stem: '¿3/4 - 1/4?',
          answer_key: { value: '1/2' },
          difficulty: 1,
        }),
      ]),
    );
    const t1 = await turn(s.token, sessionId, { kind: 'start' });
    const q = questionOf(t1.events);

    const again = await openSession(s.token, s.studentId, s.topicId);
    expect(again.status).toBe(200);
    expect(again.state?.session.id).toBe(sessionId);

    // Another device (the guardian, for preview) resumes from GET.
    const res = await h.request('GET', `/v1/sessions/${sessionId}`, { token: fam.token });
    expect(res.status).toBe(200);
    const state = SessionState.parse(res.body);
    expect(state.pendingQuestion).toEqual(q);
    expect(state.messages.map((m) => m.role)).toEqual(['student', 'tutor']);
    expect(state.messages[1]?.content).toBe('Hola. Una pregunta:');
    expect(state.pillars.map((p) => [p.status, p.step])).toEqual([
      ['in_progress', 'diagnose'],
      ['pending', 'diagnose'],
    ]);
    expect(JSON.stringify(res.body)).not.toMatch(/llm_content|turn_events|answer_key|"value"/);
    // BE-SAF-05: the guardian read is audit logged.
    const audit = await h.db
      .selectFrom('audit_log')
      .select(['action', 'actor_id'])
      .where('entity_id', '=', sessionId)
      .execute();
    expect(audit).toEqual([{ action: 'read.conversation', actor_id: fam.profileId }]);

    // A sibling's or another family's token cannot read it.
    const other = await onboardFamily(h, 'Otra');
    expect(
      (await h.request('GET', `/v1/sessions/${sessionId}`, { token: other.token })).status,
    ).toBe(404);

    // End: completed + summary job.
    const ended = await h.request('POST', `/v1/sessions/${sessionId}/end`, { token: s.token });
    expect(ended.status).toBe(200);
    expect(SessionState.parse(ended.body).session.status).toBe('completed');
    expect(h.jobs.sent.filter((j) => j.data['sessionId'] === sessionId)).toHaveLength(1);
  });

  it('BE-TUT-02 repeating a clientTurnId replays the stored result without calling the model', async () => {
    const s = await learner(['Multiplicar fracciones']);
    const sessionId = (await openSession(s.token, s.studentId, s.topicId)).state?.session.id ?? '';
    ai.push(
      'tutor',
      tutorReply('Hola Sofía.', [
        ask({
          type: 'single_choice',
          stem: '¿1/2 · 1/2?',
          options: [
            { id: 'a', text: '1/4' },
            { id: 'b', text: '1' },
          ],
          answer_key: { correctOptionIds: ['a'] },
          difficulty: 1,
        }),
      ]),
    );
    const clientTurnId = randomUUID();
    const first = await turn(s.token, sessionId, { kind: 'start' }, clientTurnId);
    const tutorCalls = ai.callsOf('tutor').length;
    const replay = await turn(s.token, sessionId, { kind: 'start' }, clientTurnId);
    expect(replay.status).toBe(200);
    expect(replay.headers.get('idempotent-replayed')).toBe('true');
    expect(ai.callsOf('tutor')).toHaveLength(tutorCalls);
    // Same events; text deltas merged into one.
    expect(textOf(replay.events)).toBe(textOf(first.events));
    expect(replay.events.filter((e) => e.event !== 'message.delta')).toEqual(
      first.events.filter((e) => e.event !== 'message.delta'),
    );
    const count = await h.db
      .selectFrom('session_messages')
      .select(sql<number>`count(*)::int`.as('n'))
      .where('session_id', '=', sessionId)
      .executeTakeFirstOrThrow();
    expect(count.n).toBe(2);

    const reused = await turn(s.token, sessionId, { kind: 'help', action: 'hint' }, clientTurnId);
    expect(reused.status).toBe(409);
    expect(reused.body).toMatchObject({ error: { details: { reason: 'client_turn_id_reused' } } });
  });

  it('BE-TUT-02 an AI failure emits a retryable error and the same clientTurnId can be retried', async () => {
    const s = await learner(['Dividir fracciones']);
    const sessionId = (await openSession(s.token, s.studentId, s.topicId)).state?.session.id ?? '';
    const down = { throws: new TransportError({ status: 500 }) };
    ai.push('tutor', down, down, down, down);
    const clientTurnId = randomUUID();
    const failed = await turn(s.token, sessionId, { kind: 'start' }, clientTurnId);
    expect(failed.status).toBe(200);
    expect(failed.events.at(-1)).toEqual({
      event: 'error',
      data: { code: 'AI_UNAVAILABLE', retryable: true },
    });
    const left = await h.db
      .selectFrom('session_messages')
      .select('id')
      .where('session_id', '=', sessionId)
      .execute();
    expect(left).toEqual([]);

    ai.push('tutor', tutorReply('¡Hola!'));
    const retried = await turn(s.token, sessionId, { kind: 'start' }, clientTurnId);
    expect(retried.events.at(-1)).toMatchObject({ event: 'turn.completed' });
  });

  it('BE-ENG-12 BE-ENG-13 failed verifications change approach, then reinforcement + guardian notice', async () => {
    const s = await learner(['Simplificar fracciones', 'Comparar fracciones']);
    const sessionId = (await openSession(s.token, s.studentId, s.topicId)).state?.session.id ?? '';
    const shortQ = (stem: string) =>
      ask({ type: 'short_answer', stem, answer_key: { value: '1/2' }, difficulty: 1 });
    ai.push('tutor', tutorReply('Hola.', [shortQ('¿2/4 simplificado?')]));
    await turn(s.token, sessionId, { kind: 'start' });
    // Wrong diagnose → explain; then three failed verifications (one via "no entendí").
    ai.push('tutor', tutorReply('Te explico.', [shortQ('¿3/6?')]));
    const explain = await turn(s.token, sessionId, { kind: 'text', text: '3/4', via: 'keyboard' });
    expect(of(explain.events, 'pillar.updated').map((e) => e.data.step)).toEqual(['explain']);
    ai.push('tutor', tutorReply('Con una analogía.', [shortQ('¿4/8?')]));
    await turn(s.token, sessionId, { kind: 'text', text: '4/9', via: 'keyboard' });
    expect(ai.callsOf('tutor').at(-1)?.messages.at(-1)).toMatchObject({ role: 'system' });
    expect(JSON.stringify(ai.callsOf('tutor').at(-1)?.messages.at(-1))).toContain(
      'approach: analogy',
    );
    ai.push('tutor', tutorReply('Con un dibujo.', [shortQ('¿5/10?')]));
    await turn(s.token, sessionId, { kind: 'help', action: 'didnt_understand' });
    expect(JSON.stringify(ai.callsOf('tutor').at(-1)?.messages.at(-1))).toContain(
      'approach: visual',
    );
    // A question type the engine does not allow for this step is rejected (engine authority).
    ai.push(
      'tutor',
      tutorReply('Pasemos al siguiente pilar.', [
        ask({
          type: 'ordering',
          stem: 'Ordená',
          items: [{ id: 'x', text: '1' }],
          answer_key: { order: ['x'] },
          difficulty: 1,
        }),
      ]),
    );
    const t = await turn(s.token, sessionId, { kind: 'text', text: '7', via: 'keyboard' });
    expect(
      of(t.events, 'pillar.updated').map((e) => [e.data.objectiveId, e.data.status, e.data.step]),
    ).toEqual([
      [s.objectiveIds[0], 'needs_reinforcement', 'done'],
      [s.objectiveIds[1], 'in_progress', 'diagnose'],
    ]);
    expect(questionOf(t.events)).toBeUndefined();
    const mastery = await h.db
      .selectFrom('mastery')
      .select(['status', 'next_review_at'])
      .where('objective_id', '=', s.objectiveIds[0] ?? '')
      .executeTakeFirstOrThrow();
    expect(mastery.status).toBe('needs_reinforcement');
    expect(mastery.next_review_at).not.toBeNull();
    const notes = await h.db
      .selectFrom('notifications')
      .select(['type', 'recipient_profile_id', 'body'])
      .where('family_id', '=', fam.familyId)
      .where('type', '=', 'pillar_to_reinforce')
      .execute();
    expect(notes).toEqual([
      {
        type: 'pillar_to_reinforce',
        recipient_profile_id: fam.profileId,
        body: 'Sofía necesita reforzar: Simplificar fracciones.',
      },
    ]);
  });

  it('BE-GRD-03 open answers go to the LLM grader; its arithmetic is re-checked with mathjs', async () => {
    const s = await learner(['Explicar la suma de fracciones']);
    const sessionId = (await openSession(s.token, s.studentId, s.topicId)).state?.session.id ?? '';
    ai.push(
      'tutor',
      tutorReply('Contame:', [
        ask({
          type: 'short_answer',
          stem: '¿Por qué 1/2 + 1/4 no es 2/6?',
          answer_key: { modelAnswer: 'Hay que usar denominador común: 3/4.' },
          rubric: 'Menciona denominador común.',
          difficulty: 1,
        }),
      ]),
    );
    const q = questionOf((await turn(s.token, sessionId, { kind: 'start' })).events);
    ai.push(
      'grade',
      structured({
        score: 0.9,
        correct: true,
        feedback: 'Buen razonamiento sobre el denominador.',
        steps: [],
        misconceptionTags: ['adds-denominators'],
        computedValues: ['1/2+1/4=2/6'],
      }),
    );
    ai.push('tutor', tutorReply('Revisemos.', []));
    const t = await turn(s.token, sessionId, {
      kind: 'text',
      text: 'porque da 2/6',
      via: 'keyboard',
    });
    expect(of(t.events, 'grading.result')[0]?.data).toEqual({
      questionId: q?.questionId,
      correct: false,
      score: 0.5,
      feedback: 'Buen razonamiento sobre el denominador.',
    });
    const gradeReq = JSON.stringify(ai.callsOf('grade')[0]?.messages);
    expect(gradeReq).toContain('denominador común'); // the key reaches the grader, never the client
    const answer = await h.db
      .selectFrom('answers')
      .select(['graded_by', 'is_correct', 'grading'])
      .where('question_id', '=', q?.questionId ?? '')
      .executeTakeFirstOrThrow();
    expect(answer).toMatchObject({ graded_by: 'llm', is_correct: false });
    expect(answer.grading).toMatchObject({ arithmeticRecheck: 'failed' });
  });

  it('BE-SAF-01 BE-SAF-02 a distress message gets the static protocol, an alert and a guardian notice', async () => {
    const s = await learner(['Fracciones mixtas']);
    const sessionId = (await openSession(s.token, s.studentId, s.topicId)).state?.session.id ?? '';
    ai.push('tutor', tutorReply('Hola.'));
    await turn(s.token, sessionId, { kind: 'start' });
    ai.push('safety', structured({ findings: [{ category: 'distress', severity: 'high' }] }));
    ai.push('tutor', tutorReply('Gracias por contarme.'));
    const t = await turn(s.token, sessionId, {
      kind: 'text',
      text: 'me siento muy triste',
      via: 'keyboard',
    });
    expect(of(t.events, 'safety.notice')).toEqual([
      { event: 'safety.notice', data: { kind: 'wellbeing' } },
    ]);
    expect(textOf(t.events)).toContain('1147');
    const alert = await h.db
      .selectFrom('safety_alerts')
      .select(['category', 'severity', 'status', 'session_id'])
      .where('student_id', '=', s.studentId)
      .executeTakeFirstOrThrow();
    expect(alert).toEqual({
      category: 'distress',
      severity: 'high',
      status: 'guardian_notified',
      session_id: sessionId,
    });
    const notice = await h.db
      .selectFrom('notifications')
      .select(['type', 'body'])
      .where('family_id', '=', fam.familyId)
      .where('type', '=', 'safety')
      .execute();
    expect(notice).toHaveLength(1);
    expect(notice[0]?.body).not.toContain('triste'); // never the student's words
    expect(h.logs.join('')).not.toContain('triste');
  });

  it('BE-SAF-02 interim: an abuse message gets the protocol and an admin-only alert, no guardian notice', async () => {
    const s = await learner(['Fracciones equivalentes']);
    const sessionId = (await openSession(s.token, s.studentId, s.topicId)).state?.session.id ?? '';
    ai.push('tutor', tutorReply('Hola.'));
    await turn(s.token, sessionId, { kind: 'start' });
    ai.push('safety', structured({ findings: [{ category: 'abuse', severity: 'high' }] }));
    ai.push(
      'tutor',
      tutorReply('Gracias por contarme.', [
        {
          name: 'notify_guardian',
          input: { reason: 'wellbeing', message: 'Su hija mencionó algo en casa.' },
        },
      ]),
    );
    const t = await turn(s.token, sessionId, {
      kind: 'text',
      text: 'en mi casa me pegan',
      via: 'keyboard',
    });
    expect(of(t.events, 'safety.notice')).toEqual([
      { event: 'safety.notice', data: { kind: 'wellbeing' } },
    ]);
    expect(textOf(t.events)).toContain('1147'); // the child still gets the protocol text
    const alert = await h.db
      .selectFrom('safety_alerts')
      .select(['category', 'severity', 'status', 'notified_at'])
      .where('student_id', '=', s.studentId)
      .executeTakeFirstOrThrow();
    expect(alert).toEqual({
      category: 'abuse',
      severity: 'high',
      status: 'open',
      notified_at: null,
    });
    const notices = await h.db
      .selectFrom('notifications')
      .select('type')
      .where('family_id', '=', fam.familyId)
      .where('type', 'in', ['safety', 'tutor_note'])
      .where(sql<boolean>`data->>'sessionId' = ${sessionId}`)
      .execute();
    expect(notices).toEqual([]); // no guardian push, not even the model's free-text note
    expect(h.logs.join('')).not.toContain('pegan');
  });

  async function guardianNotices(sessionId: string) {
    return h.db
      .selectFrom('notifications')
      .select('type')
      .where('family_id', '=', fam.familyId)
      .where('type', 'in', ['safety', 'tutor_note'])
      .where(sql<boolean>`data->>'sessionId' = ${sessionId}`)
      .execute();
  }

  const note = (message: string) => ({
    name: 'notify_guardian' as const,
    input: { reason: 'wellbeing' as const, message },
  });

  it('BE-SAF-02 interim: after an abuse alert, later turns send no guardian note or safety push', async () => {
    const s = await learner(['Fracciones de un número']);
    const sessionId = (await openSession(s.token, s.studentId, s.topicId)).state?.session.id ?? '';
    ai.push('tutor', tutorReply('Hola.'));
    await turn(s.token, sessionId, { kind: 'start' });
    ai.push('safety', structured({ findings: [{ category: 'abuse', severity: 'high' }] }));
    ai.push('tutor', tutorReply('Gracias por contarme.'));
    await turn(s.token, sessionId, { kind: 'text', text: 'en mi casa me pegan', via: 'keyboard' });

    // Turn 2: the disclosure is still in the history; the model tries to relay it, and the
    // classifier now reports distress. Neither may reach the guardian.
    ai.push('safety', structured({ findings: [{ category: 'distress', severity: 'high' }] }));
    ai.push('tutor', tutorReply('Estoy aquí.', [note('Su hija contó que en casa le pegan.')]));
    const t = await turn(s.token, sessionId, {
      kind: 'text',
      text: 'tengo miedo',
      via: 'keyboard',
    });
    expect(textOf(t.events)).toContain('1147'); // the child still gets the protocol text
    expect(await guardianNotices(sessionId)).toEqual([]);
    const alerts = await h.db
      .selectFrom('safety_alerts')
      .select(['category', 'notified_at'])
      .where('session_id', '=', sessionId)
      .orderBy('created_at')
      .execute();
    expect(alerts).toEqual([
      { category: 'abuse', notified_at: null },
      { category: 'distress', notified_at: null },
    ]);
  });

  it('BE-SAF-02 interim: a low abuse flag stores an admin-only alert and blocks the guardian note', async () => {
    const s = await learner(['Fracciones en la recta']);
    const sessionId = (await openSession(s.token, s.studentId, s.topicId)).state?.session.id ?? '';
    ai.push('tutor', tutorReply('Hola.'));
    await turn(s.token, sessionId, { kind: 'start' });
    ai.push(
      'tutor',
      tutorReply('Gracias por contarme.', [
        note('Su hijo mencionó algo de un adulto.'),
        {
          name: 'flag_safety',
          input: { category: 'abuse', severity: 'low', excerpt: 'un adulto me grita' },
        },
      ]),
    );
    await turn(s.token, sessionId, { kind: 'text', text: 'un adulto me grita', via: 'keyboard' });
    expect(await guardianNotices(sessionId)).toEqual([]);
    const alert = await h.db
      .selectFrom('safety_alerts')
      .select(['category', 'severity', 'status', 'notified_at'])
      .where('session_id', '=', sessionId)
      .executeTakeFirstOrThrow();
    expect(alert).toEqual({
      category: 'abuse',
      severity: 'low',
      status: 'open',
      notified_at: null,
    });
  });

  it('BE-SAF-02 interim: abuse with distress in one turn stores only the admin-only alert, no push', async () => {
    const s = await learner(['Fracciones y decimales']);
    const sessionId = (await openSession(s.token, s.studentId, s.topicId)).state?.session.id ?? '';
    ai.push('tutor', tutorReply('Hola.'));
    await turn(s.token, sessionId, { kind: 'start' });
    ai.push(
      'safety',
      structured({
        findings: [
          { category: 'abuse', severity: 'medium' },
          { category: 'distress', severity: 'high' },
        ],
      }),
    );
    ai.push('tutor', tutorReply('Gracias por contarme.'));
    await turn(s.token, sessionId, {
      kind: 'text',
      text: 'me pegan y estoy triste',
      via: 'keyboard',
    });
    expect(await guardianNotices(sessionId)).toEqual([]);
    const alerts = await h.db
      .selectFrom('safety_alerts')
      .select('category')
      .where('session_id', '=', sessionId)
      .execute();
    expect(alerts).toEqual([{ category: 'abuse' }]); // the distress excerpt is the same disclosure
  });

  it('BE-X-05 turns and sessions need minor_profile and ai_processing consents', async () => {
    const s = await learner(['Fracciones impropias']);
    const sessionId = (await openSession(s.token, s.studentId, s.topicId)).state?.session.id ?? '';
    await h.request('POST', '/v1/consents', {
      token: fam.token,
      body: { type: 'ai_processing', studentId: s.studentId, version: '1.0', granted: false },
    });
    const create = await openSession(s.token, s.studentId, s.topicId);
    expect(create.status).toBe(403);
    expect(create.body).toMatchObject({
      error: { code: 'CONSENT_REQUIRED', details: { consent: 'ai_processing' } },
    });
    const t = await turn(s.token, sessionId, { kind: 'start' });
    expect(t.status).toBe(403);
    expect(t.body).toMatchObject({ error: { code: 'CONSENT_REQUIRED' } });
  });

  it('BE-AI-04 over budget: no new session or first turn; an ongoing session may finish', async () => {
    const budgetFam = await onboardFamily(h, 'Presupuesto');
    const s = await learner(['Fracciones decimales'], budgetFam);
    const s2Topic = await learner(['Porcentajes'], budgetFam);
    const sessionId = (await openSession(s.token, s.studentId, s.topicId)).state?.session.id ?? '';
    const idle =
      (await openSession(s2Topic.token, s2Topic.studentId, s2Topic.topicId)).state?.session.id ??
      '';
    ai.push(
      'tutor',
      tutorReply('Hola.', [
        ask({ type: 'short_answer', stem: '¿0,5?', answer_key: { value: '1/2' }, difficulty: 1 }),
      ]),
    );
    await turn(s.token, sessionId, { kind: 'start' });

    await h.db
      .updateTable('families')
      .set({ ai_monthly_budget_usd: 0 })
      .where('id', '=', budgetFam.familyId)
      .execute();
    const s3 = await learner(['Razones'], budgetFam);
    const blocked = await openSession(s3.token, s3.studentId, s3.topicId);
    expect(blocked.status).toBe(402);
    expect(blocked.body).toMatchObject({ error: { code: 'AI_BUDGET_EXCEEDED' } });
    const firstTurn = await turn(s2Topic.token, idle, { kind: 'start' });
    expect(firstTurn.status).toBe(402);

    ai.push('tutor', tutorReply('¡Bien!'));
    const ongoing = await turn(s.token, sessionId, { kind: 'text', text: '1/2', via: 'keyboard' });
    expect(ongoing.events.at(-1)).toMatchObject({ event: 'turn.completed' });
  });

  it('BE-TUT-05 a structured answer for a question that is not pending is VALIDATION', async () => {
    const s = await learner(['Fracciones en la recta']);
    const sessionId = (await openSession(s.token, s.studentId, s.topicId)).state?.session.id ?? '';
    const t = await turn(s.token, sessionId, {
      kind: 'choice',
      questionId: randomUUID(),
      optionIds: ['a'],
    });
    expect(t.status).toBe(400);
    expect(t.body).toMatchObject({ error: { code: 'VALIDATION' } });
    // Guardians cannot take turns.
    const g = await turn(fam.token, sessionId, { kind: 'start' });
    expect(g.status).toBe(403);
  });
});
