import type {
  CatalogSubject,
  LearningObjective,
  StudentSubject,
  Topic,
  TopicDetail,
  TopicListQuery,
  UpdateObjectiveRequest,
  UpdateTopicRequest,
} from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import type { ApiDeps } from '../../deps.ts';
import type { GuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import {
  assertSelf,
  assertStudentVisible,
  READ_CONSENTS,
  requireConsents,
  type MemberAuth,
} from '../materials/access.ts';
import type { Tx } from '../students/repo.ts';
import { findTopicDetail, selectObjectives, selectTopics, toObjective, toTopic } from './repo.ts';

async function studentAccess(api: ApiDeps, auth: MemberAuth, studentId: string): Promise<void> {
  assertSelf(auth, studentId);
  await withUserContext(api.db, auth.claims, (tx) => assertStudentVisible(tx, studentId));
  await requireConsents(api, auth, studentId, READ_CONSENTS);
}

/** Calendar year in the family's timezone (BE-X-09), as stored in `student_subjects`. */
async function currentSchoolYear(tx: Tx, now: Date): Promise<number> {
  const family = await tx.selectFrom('families').select('timezone').executeTakeFirst();
  const timeZone = family?.timezone ?? 'UTC';
  return Number(new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric' }).format(now));
}

/**
 * `GET /v1/subjects` [BE-AUTH-14]: the global subject catalog (readable by every signed-in user
 * under RLS), ordered by Spanish name. Used by the add-student form and the material review.
 */
export async function listSubjectCatalog(
  api: ApiDeps,
  auth: MemberAuth,
): Promise<CatalogSubject[]> {
  return withUserContext(api.db, auth.claims, (tx) =>
    tx
      .selectFrom('subjects')
      .select(['id', 'code', 'name_es as nameEs', 'name_en as nameEn', 'is_language as isLanguage'])
      .orderBy('name_es')
      .orderBy('id')
      .execute(),
  );
}

/**
 * `GET /v1/students/:id/subjects`: subjects the student is enrolled in this school year or has
 * topics in.
 */
export async function listStudentSubjects(
  api: ApiDeps,
  auth: MemberAuth,
  studentId: string,
): Promise<StudentSubject[]> {
  await studentAccess(api, auth, studentId);
  return withUserContext(api.db, auth.claims, async (tx) => {
    const year = await currentSchoolYear(tx, api.now());
    const rows = await tx
      .selectFrom('subjects as s')
      .select((eb) => [
        's.id',
        's.code',
        's.name_es',
        's.name_en',
        's.is_language',
        eb
          .exists(
            eb
              .selectFrom('student_subjects as ss')
              .select('ss.subject_id')
              .whereRef('ss.subject_id', '=', 's.id')
              .where('ss.student_id', '=', studentId)
              .where('ss.school_year', '=', year),
          )
          .as('enrolled'),
        eb
          .selectFrom('topics as t')
          .select((e) => e.fn.countAll<string>().as('n'))
          .whereRef('t.subject_id', '=', 's.id')
          .where('t.student_id', '=', studentId)
          .as('topic_count'),
      ])
      .where((eb) =>
        eb.or([
          eb.exists(
            eb
              .selectFrom('student_subjects as ss')
              .select('ss.subject_id')
              .whereRef('ss.subject_id', '=', 's.id')
              .where('ss.student_id', '=', studentId),
          ),
          eb.exists(
            eb
              .selectFrom('topics as t')
              .select('t.id')
              .whereRef('t.subject_id', '=', 's.id')
              .where('t.student_id', '=', studentId),
          ),
        ]),
      )
      .orderBy('s.name_es')
      .execute();
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      nameEs: r.name_es,
      nameEn: r.name_en,
      isLanguage: r.is_language,
      enrolled: r.enrolled === true,
      topicCount: Number(r.topic_count ?? 0),
    }));
  });
}

/** `GET /v1/students/:id/topics?subjectId`. */
export async function listStudentTopics(
  api: ApiDeps,
  auth: MemberAuth,
  studentId: string,
  query: TopicListQuery,
): Promise<Topic[]> {
  await studentAccess(api, auth, studentId);
  const rows = await withUserContext(api.db, auth.claims, (tx) => {
    let q = selectTopics(tx)
      .where('topics.student_id', '=', studentId)
      .orderBy('topics.subject_id')
      .orderBy('topics.position')
      .orderBy('topics.created_at');
    if (query.subjectId !== undefined) q = q.where('topics.subject_id', '=', query.subjectId);
    return q.execute();
  });
  return rows.map(toTopic);
}

/** `GET /v1/topics/:id`: the topic and its objectives (pillars). */
export async function getTopic(api: ApiDeps, auth: MemberAuth, id: string): Promise<TopicDetail> {
  const topic = await withUserContext(api.db, auth.claims, (tx) => findTopicDetail(tx, id));
  if (!topic) throw new AppError('NOT_FOUND');
  await requireConsents(api, auth, topic.studentId, READ_CONSENTS);
  return topic;
}

/** `PATCH /v1/topics/:id` (guardian). */
export async function updateTopic(
  api: ApiDeps,
  auth: GuardianAuth,
  id: string,
  body: UpdateTopicRequest,
): Promise<TopicDetail> {
  const current = await withUserContext(api.db, auth.claims, (tx) =>
    tx.selectFrom('topics').select('student_id').where('id', '=', id).executeTakeFirst(),
  );
  if (!current) throw new AppError('NOT_FOUND');
  await requireConsents(api, auth, current.student_id, READ_CONSENTS);
  return withUserContext(api.db, auth.claims, async (tx) => {
    await tx
      .updateTable('topics')
      .set({
        ...(body.title === undefined ? {} : { title: body.title }),
        ...(body.summary === undefined ? {} : { summary: body.summary }),
        ...(body.termLabel === undefined ? {} : { term_label: body.termLabel }),
        ...(body.position === undefined ? {} : { position: body.position }),
      })
      .where('id', '=', id)
      .execute();
    const topic = await findTopicDetail(tx, id);
    if (!topic) throw new AppError('NOT_FOUND');
    return topic;
  });
}

/** `PATCH /v1/objectives/:id` (guardian). */
export async function updateObjective(
  api: ApiDeps,
  auth: GuardianAuth,
  id: string,
  body: UpdateObjectiveRequest,
): Promise<LearningObjective> {
  const current = await withUserContext(api.db, auth.claims, (tx) =>
    tx
      .selectFrom('learning_objectives as lo')
      .innerJoin('topics as t', 't.id', 'lo.topic_id')
      .select('t.student_id')
      .where('lo.id', '=', id)
      .executeTakeFirst(),
  );
  if (!current) throw new AppError('NOT_FOUND');
  await requireConsents(api, auth, current.student_id, READ_CONSENTS);
  return withUserContext(api.db, auth.claims, async (tx) => {
    await tx
      .updateTable('learning_objectives')
      .set({
        ...(body.title === undefined ? {} : { title: body.title }),
        ...(body.description === undefined ? {} : { description: body.description }),
        ...(body.position === undefined ? {} : { position: body.position }),
      })
      .where('id', '=', id)
      .execute();
    const row = await selectObjectives(tx).where('id', '=', id).executeTakeFirst();
    if (!row) throw new AppError('NOT_FOUND');
    return toObjective(row);
  });
}
