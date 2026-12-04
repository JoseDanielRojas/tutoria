// BE-ING-05 confirmation logic. Runs in a guardian's RLS transaction, or in a service-role
// transaction for a student (students cannot write topics/objectives under RLS); so every query
// here filters by family_id and by the material's student explicitly.
import { MAX_OBJECTIVES, MIN_OBJECTIVES, type ConfirmMaterialRequest } from '@tutoria/contracts';
import { AppError } from '../../lib/errors.ts';
import { PG, pgErrorCode } from '../../lib/pg-errors.ts';
import type { Tx } from '../students/repo.ts';

export interface ConfirmScope {
  familyId: string;
  /** Set for a student caller: the material must be theirs. */
  studentId: string | null;
  now: Date;
}

function invalid(code: string, path: string[] = []): AppError {
  return new AppError('VALIDATION', undefined, 'Invalid confirmation', [{ path, code }]);
}

function mapWriteError(err: unknown): never {
  if (pgErrorCode(err) === PG.foreignKeyViolation) throw invalid('unknown_reference');
  throw err;
}

/** Creates/updates the topic and its 3-6 objectives and marks the material `ready`. */
export async function confirmMaterialTx(
  tx: Tx,
  scope: ConfirmScope,
  materialId: string,
  body: ConfirmMaterialRequest,
): Promise<{ studentId: string; topicId: string }> {
  let q = tx
    .selectFrom('materials')
    .select(['id', 'student_id', 'status'])
    .where('id', '=', materialId)
    .where('family_id', '=', scope.familyId);
  if (scope.studentId !== null) q = q.where('student_id', '=', scope.studentId);
  // Row lock: two concurrent confirmations must not create two topics.
  const material = await q.forUpdate().executeTakeFirst();
  if (!material) throw new AppError('NOT_FOUND');
  if (material.status !== 'needs_confirmation') {
    throw new AppError('CONFLICT', undefined, 'Material is not awaiting confirmation', {
      reason: material.status === 'ready' ? 'already_confirmed' : 'not_awaiting_confirmation',
      status: material.status,
    });
  }
  const studentId = material.student_id;

  const subject = await tx
    .selectFrom('subjects')
    .select('id')
    .where('id', '=', body.subjectId)
    .executeTakeFirst();
  if (!subject) throw invalid('unknown_subject', ['subjectId']);

  let topicId: string;
  let topicTitle: string;
  if (body.topicId !== undefined) {
    const topic = await tx
      .selectFrom('topics')
      .select(['id', 'subject_id', 'title'])
      .where('id', '=', body.topicId)
      .where('family_id', '=', scope.familyId)
      .where('student_id', '=', studentId)
      .executeTakeFirst();
    if (!topic) throw invalid('unknown_topic', ['topicId']);
    if (topic.subject_id !== body.subjectId) throw invalid('subject_mismatch', ['subjectId']);
    topicId = topic.id;
    topicTitle = topic.title;

    const existing = await tx
      .selectFrom('learning_objectives')
      .select(['id', 'position'])
      .where('topic_id', '=', topicId)
      .where('family_id', '=', scope.familyId)
      .execute();
    const existingIds = new Set(existing.map((o) => o.id));
    const renames = body.objectives.filter((o) => o.id !== undefined);
    const adds = body.objectives.filter((o) => o.id === undefined);
    if (renames.some((o) => !existingIds.has(o.id ?? ''))) {
      throw invalid('unknown_objective', ['objectives']);
    }
    const total = existing.length + adds.length;
    if (total < MIN_OBJECTIVES || total > MAX_OBJECTIVES) {
      throw invalid('objective_count', ['objectives']);
    }
    for (const o of renames) {
      await tx
        .updateTable('learning_objectives')
        .set({
          title: o.title,
          ...(o.description === undefined ? {} : { description: o.description }),
          ...(o.templateObjectiveId === undefined
            ? {}
            : { template_objective_id: o.templateObjectiveId }),
        })
        .where('id', '=', o.id ?? '')
        .where('family_id', '=', scope.familyId)
        .execute()
        .catch(mapWriteError);
    }
    const start = existing.reduce((max, o) => Math.max(max, o.position + 1), 0);
    if (adds.length > 0) {
      await tx
        .insertInto('learning_objectives')
        .values(
          adds.map((o, i) => ({
            family_id: scope.familyId,
            topic_id: topicId,
            title: o.title,
            description: o.description ?? null,
            position: start + i,
            template_objective_id: o.templateObjectiveId ?? null,
          })),
        )
        .execute()
        .catch(mapWriteError);
    }
  } else if (body.newTopic !== undefined) {
    const student = await tx
      .selectFrom('students')
      .select('grade')
      .where('id', '=', studentId)
      .where('family_id', '=', scope.familyId)
      .executeTakeFirstOrThrow();
    const last = await tx
      .selectFrom('topics')
      .select((eb) => eb.fn.max('position').as('max'))
      .where('student_id', '=', studentId)
      .where('family_id', '=', scope.familyId)
      .where('subject_id', '=', body.subjectId)
      .executeTakeFirst();
    const created = await tx
      .insertInto('topics')
      .values({
        family_id: scope.familyId,
        student_id: studentId,
        subject_id: body.subjectId,
        title: body.newTopic.title,
        summary: body.newTopic.summary ?? null,
        grade: student.grade,
        source: 'material',
        template_topic_id: body.newTopic.templateTopicId ?? null,
        term_label: body.newTopic.termLabel ?? null,
        position: last?.max === null || last?.max === undefined ? 0 : last.max + 1,
      })
      .returning(['id', 'title'])
      .executeTakeFirstOrThrow()
      .catch(mapWriteError);
    topicId = created.id;
    topicTitle = created.title;
    await tx
      .insertInto('learning_objectives')
      .values(
        body.objectives.map((o, i) => ({
          family_id: scope.familyId,
          topic_id: topicId,
          title: o.title,
          description: o.description ?? null,
          position: i,
          template_objective_id: o.templateObjectiveId ?? null,
        })),
      )
      .execute()
      .catch(mapWriteError);
  } else {
    throw invalid('topic_required', ['topicId']);
  }

  await tx
    .updateTable('materials')
    .set({
      subject_id: body.subjectId,
      topic_id: topicId,
      title: topicTitle,
      status: 'ready',
      confirmed_at: scope.now,
      error: null,
    })
    .where('id', '=', materialId)
    .where('family_id', '=', scope.familyId)
    .execute();
  return { studentId, topicId };
}
