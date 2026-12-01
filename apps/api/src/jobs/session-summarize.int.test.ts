// Run: TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres pnpm test:integration
import { randomUUID } from 'node:crypto';
import { createAiClient } from '@tutoria/ai';
import { noSleep } from '@tutoria/ai/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDbUsageRepository } from '../modules/ai-usage/privileged/usage-repo.ts';
import { createStudent, onboardFamily } from '../testing/fixtures.ts';
import { createHarness, TEST_DATABASE_URL, type Harness } from '../testing/harness.ts';
import { structured, TutorTestTransport } from '../testing/tutor-ai.ts';
import { handleSessionSummarize } from './session-summarize.ts';

describe.skipIf(!TEST_DATABASE_URL)('job session.summarize (BE-AI-05)', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.close();
  });

  it('BE-AI-05 BE-SAF-03 stores the summary once and leaves flagged messages out', async () => {
    const fam = await onboardFamily(h, 'Resumen');
    const student = await createStudent(h, fam.token);
    const subject = await h.db
      .insertInto('subjects')
      .values({ code: `es-${randomUUID()}`, name_es: 'Español', name_en: 'Spanish' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const topic = await h.db
      .insertInto('topics')
      .values({
        family_id: fam.familyId,
        student_id: student.id,
        subject_id: subject.id,
        title: 'Sustantivos',
        grade: 4,
        source: 'manual',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const session = await h.db
      .insertInto('tutoring_sessions')
      .values({
        family_id: fam.familyId,
        student_id: student.id,
        topic_id: topic.id,
        status: 'completed',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const msg = (seq: number, role: 'student' | 'tutor', content: string) => ({
      family_id: fam.familyId,
      session_id: session.id,
      seq,
      role,
      content,
    });
    const rows = await h.db
      .insertInto('session_messages')
      .values([
        msg(1, 'student', 'hola'),
        msg(2, 'tutor', '¿Qué es un sustantivo?'),
        msg(3, 'student', 'vivo en calle 5'),
      ])
      .returning(['id', 'seq'])
      .execute();
    await h.db
      .insertInto('safety_alerts')
      .values({
        family_id: fam.familyId,
        student_id: student.id,
        session_id: session.id,
        message_id: rows.find((r) => r.seq === 3)?.id ?? null,
        category: 'personal_data',
        severity: 'low',
        excerpt: 'x',
      })
      .execute();

    const transport = new TutorTestTransport().push(
      'summarize',
      structured({ summary: 'Repasamos sustantivos. Próximo paso: adjetivos.' }),
    );
    const ai = createAiClient({
      transport,
      usage: createDbUsageRepository(h.db, 'worker'),
      sleep: noSleep,
    });
    const deps = { db: h.db, ai, logger: h.api.logger };
    const job = { familyId: fam.familyId, sessionId: session.id };

    expect(await handleSessionSummarize(deps, job)).toBe('summarized');
    expect(await handleSessionSummarize(deps, job)).toBe('already_summarized');
    expect(transport.callsOf('summarize')).toHaveLength(1);
    const sent = JSON.stringify(transport.callsOf('summarize')[0]?.messages);
    expect(sent).toContain('sustantivo');
    expect(sent).not.toContain('calle 5');
    const stored = await h.db
      .selectFrom('tutoring_sessions')
      .select('summary')
      .where('id', '=', session.id)
      .executeTakeFirstOrThrow();
    expect(stored.summary).toBe('Repasamos sustantivos. Próximo paso: adjetivos.');

    // Another family's id never matches (filtered by family_id).
    const other = await onboardFamily(h, 'Otra');
    expect(
      await handleSessionSummarize(deps, { familyId: other.familyId, sessionId: session.id }),
    ).toBe('not_found');
    await h.db.deleteFrom('topics').where('id', '=', topic.id).execute();
    await h.db.deleteFrom('subjects').where('id', '=', subject.id).execute();
  });
});
