// Curriculum fixtures for integration tests (written as the owner role, like a seed).
import { randomUUID } from 'node:crypto';
import type { AnswerInput } from '@tutoria/contracts';
import type { Harness } from './harness.ts';

export interface TopicFixture {
  subjectId: string;
  topicId: string;
  objectiveIds: string[];
}

/** A subject (unique code), a topic of the student and `objectives` learning objectives. */
export async function createTopic(
  h: Harness,
  familyId: string,
  studentId: string,
  objectives = 2,
  subjectId?: string,
): Promise<TopicFixture> {
  const subject =
    subjectId ??
    (
      await h.db
        .insertInto('subjects')
        .values({ code: `test-${randomUUID()}`, name_es: 'Ciencias', name_en: 'Science' })
        .returning('id')
        .executeTakeFirstOrThrow()
    ).id;
  const topic = await h.db
    .insertInto('topics')
    .values({
      family_id: familyId,
      student_id: studentId,
      subject_id: subject,
      title: 'Fracciones',
      grade: 4,
      source: 'manual',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  const rows = await h.db
    .insertInto('learning_objectives')
    .values(
      Array.from({ length: objectives }, (_, i) => ({
        family_id: familyId,
        topic_id: topic.id,
        title: `Pilar ${i + 1}`,
        position: i,
      })),
    )
    .returning('id')
    .execute();
  return { subjectId: subject, topicId: topic.id, objectiveIds: rows.map((r) => r.id) };
}

export async function deleteSubjects(h: Harness, subjectIds: readonly string[]): Promise<void> {
  if (subjectIds.length === 0) return;
  await h.db.deleteFrom('topics').where('subject_id', 'in', subjectIds).execute();
  await h.db.deleteFrom('misconceptions').where('subject_id', 'in', subjectIds).execute();
  await h.db.deleteFrom('subjects').where('id', 'in', subjectIds).execute();
}

/** The right answer for a question, built from its key (read directly from question_keys). */
export async function correctAnswer(h: Harness, questionId: string): Promise<AnswerInput> {
  const q = await h.db
    .selectFrom('questions as q')
    .innerJoin('question_keys as k', 'k.question_id', 'q.id')
    .select(['q.type', 'k.answer_key'])
    .where('q.id', '=', questionId)
    .executeTakeFirstOrThrow();
  const key = q.answer_key as {
    correctOptionIds?: string[];
    trueFalse?: boolean;
    blanks?: string[];
    order?: string[];
    pairs?: { left: string; right: string }[];
    value?: string;
  };
  switch (q.type) {
    case 'single_choice':
    case 'multiple_choice':
      return { kind: 'choice', optionIds: key.correctOptionIds ?? [] };
    case 'true_false_justify':
      return {
        kind: 'choice',
        optionIds: [key.trueFalse ? 'true' : 'false'],
        justification: 'Porque multiplico arriba y abajo por 2.',
      };
    case 'fill_blanks':
      return { kind: 'fill', blanks: key.blanks ?? [] };
    case 'ordering':
      return { kind: 'order', itemIds: key.order ?? [] };
    case 'matching':
      return { kind: 'match', pairs: (key.pairs ?? []).map((p) => [p.left, p.right]) };
    case 'math_procedure':
      return { kind: 'steps', steps: ['3/4 + 1/8', '6/8 + 1/8', key.value ?? ''] };
    case 'short_answer':
      return { kind: 'text', text: key.value ?? 'x' };
    default:
      return { kind: 'text', text: 'Una fracción que vale lo mismo.' };
  }
}
