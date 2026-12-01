import type { LearningObjective, Topic, TopicDetail } from '@tutoria/contracts';
import { sql } from 'kysely';
import type { Tx } from '../students/repo.ts';

/** Topics visible under the current claims (RLS). */
export function selectTopics(tx: Tx) {
  return tx
    .selectFrom('topics')
    .select([
      'topics.id',
      'topics.student_id',
      'topics.subject_id',
      'topics.title',
      'topics.summary',
      'topics.grade',
      'topics.source',
      'topics.template_topic_id',
      'topics.term_label',
      'topics.position',
      'topics.created_at',
      'topics.updated_at',
      sql<number>`(select count(*)::int from learning_objectives lo where lo.topic_id = topics.id)`.as(
        'objective_count',
      ),
    ]);
}

type TopicRow = Awaited<ReturnType<ReturnType<typeof selectTopics>['execute']>>[number];

export function toTopic(r: TopicRow): Topic {
  return {
    id: r.id,
    studentId: r.student_id,
    subjectId: r.subject_id,
    title: r.title,
    summary: r.summary,
    grade: r.grade,
    source: r.source,
    templateTopicId: r.template_topic_id,
    termLabel: r.term_label,
    position: r.position,
    objectiveCount: r.objective_count,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
  };
}

export function selectObjectives(tx: Tx) {
  return tx
    .selectFrom('learning_objectives')
    .select(['id', 'topic_id', 'title', 'description', 'position', 'template_objective_id']);
}

type ObjectiveRow = Awaited<ReturnType<ReturnType<typeof selectObjectives>['execute']>>[number];

export function toObjective(r: ObjectiveRow): LearningObjective {
  return {
    id: r.id,
    topicId: r.topic_id,
    title: r.title,
    description: r.description,
    position: r.position,
    templateObjectiveId: r.template_objective_id,
  };
}

export async function findTopicDetail(tx: Tx, id: string): Promise<TopicDetail | null> {
  const topic = await selectTopics(tx).where('topics.id', '=', id).executeTakeFirst();
  if (!topic) return null;
  const objectives = await selectObjectives(tx)
    .where('topic_id', '=', id)
    .orderBy('position')
    .orderBy('created_at')
    .execute();
  return { ...toTopic(topic), objectives: objectives.map(toObjective) };
}
