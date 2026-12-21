// School events persistence [BE-CAL-02] [DB-21]. Every query filters by family_id explicitly,
// so the same functions run under user claims (RLS) and in the worker's service role (DB-04).
import type { NormalizedEvent } from '@tutoria/calendar';
import type { SchoolEvent } from '@tutoria/contracts';
import type { DB } from '@tutoria/db';
import { sql, type Transaction } from 'kysely';
import { statusFor, type MatchCatalog, type MatchedEvent } from './matching.ts';

export type Tx = Transaction<DB>;

export interface EventFilter {
  familyId: string;
  ids?: readonly string[];
  from?: Date;
  to?: Date;
  /** Only events targeted at this student. */
  studentId?: string;
  includeCancelled?: boolean;
}

/** Events visible under the current role, mapped to the contract. */
export async function loadEvents(tx: Tx, f: EventFilter): Promise<SchoolEvent[]> {
  let q = tx
    .selectFrom('school_events as e')
    .select([
      'e.id',
      'e.type',
      'e.title',
      'e.description',
      'e.subject_id',
      'e.starts_at',
      'e.ends_at',
      'e.all_day',
      'e.status',
      'e.source',
      'e.connection_id',
      'e.topic_labels',
      'e.created_at',
      'e.updated_at',
      sql<
        string[]
      >`array(select s.student_id from school_event_students s where s.event_id = e.id order by s.student_id)`.as(
        'student_ids',
      ),
      sql<
        string[]
      >`array(select t.topic_id from school_event_topics t where t.event_id = e.id order by t.topic_id)`.as(
        'topic_ids',
      ),
    ])
    .where('e.family_id', '=', f.familyId)
    .orderBy('e.starts_at')
    .orderBy('e.id');
  if (f.ids !== undefined) {
    if (f.ids.length === 0) return [];
    q = q.where('e.id', 'in', [...f.ids]);
  }
  if (f.to !== undefined) q = q.where('e.starts_at', '<=', f.to);
  if (f.from !== undefined) {
    const from = f.from;
    q = q.where(sql<boolean>`coalesce(e.ends_at, e.starts_at) >= ${from}`);
  }
  if (f.studentId !== undefined) {
    const studentId = f.studentId;
    q = q.where((eb) =>
      eb.exists(
        eb
          .selectFrom('school_event_students as s')
          .select('s.event_id')
          .whereRef('s.event_id', '=', 'e.id')
          .where('s.student_id', '=', studentId),
      ),
    );
  }
  if (!f.includeCancelled) q = q.where('e.status', '<>', 'cancelled');
  const rows = await q.execute();
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    title: r.title,
    description: r.description,
    subjectId: r.subject_id,
    startsAt: r.starts_at.toISOString(),
    endsAt: r.ends_at?.toISOString() ?? null,
    allDay: r.all_day,
    status: r.status,
    source: r.source,
    connectionId: r.connection_id,
    studentIds: r.student_ids,
    topicIds: r.topic_ids,
    topicLabels: r.topic_labels,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
  }));
}

export async function setEventStudents(
  tx: Tx,
  familyId: string,
  eventId: string,
  studentIds: readonly string[],
): Promise<void> {
  await tx
    .deleteFrom('school_event_students')
    .where('family_id', '=', familyId)
    .where('event_id', '=', eventId)
    .execute();
  const unique = [...new Set(studentIds)];
  if (unique.length === 0) return;
  await tx
    .insertInto('school_event_students')
    .values(unique.map((student_id) => ({ event_id: eventId, student_id, family_id: familyId })))
    .execute();
}

export async function setEventTopics(
  tx: Tx,
  familyId: string,
  eventId: string,
  topicIds: readonly string[],
  mode: 'replace' | 'add' = 'replace',
): Promise<void> {
  if (mode === 'replace') {
    await tx
      .deleteFrom('school_event_topics')
      .where('family_id', '=', familyId)
      .where('event_id', '=', eventId)
      .execute();
  }
  const unique = [...new Set(topicIds)];
  if (unique.length === 0) return;
  await tx
    .insertInto('school_event_topics')
    .values(unique.map((topic_id) => ({ event_id: eventId, topic_id, family_id: familyId })))
    .onConflict((oc) => oc.columns(['event_id', 'topic_id']).doNothing())
    .execute();
}

/** Subjects, the family's students and their topics, for matching. */
export async function loadCatalog(tx: Tx, familyId: string): Promise<MatchCatalog> {
  const [subjects, students, topics] = await Promise.all([
    tx.selectFrom('subjects').select(['id', 'code']).execute(),
    tx
      .selectFrom('students')
      .select(['id', 'display_name'])
      .where('family_id', '=', familyId)
      .orderBy('created_at')
      .execute(),
    tx
      .selectFrom('topics')
      .select(['id', 'student_id', 'subject_id', 'title'])
      .where('family_id', '=', familyId)
      .execute(),
  ]);
  return {
    subjects,
    students: students.map((s) => ({ id: s.id, displayName: s.display_name })),
    topics: topics.map((t) => ({
      id: t.id,
      studentId: t.student_id,
      subjectId: t.subject_id,
      title: t.title,
    })),
  };
}

export interface SourceEventItem {
  event: NormalizedEvent;
  match: MatchedEvent;
}

export interface UpsertResult {
  created: number;
  updated: number;
  cancelled: number;
  /** Students targeted by exams that were created, moved or reactivated (BE-PLN-05). */
  examStudentIds: string[];
}

/**
 * [BE-CAL-02] Upsert by (connection_id, source_ref); `cancelRefs` become `cancelled`.
 * On update, source fields are refreshed; a guardian's confirmation and subject are kept unless
 * the source now names a subject; students are replaced only when the source names them.
 */
export async function upsertSourceEvents(
  tx: Tx,
  input: {
    familyId: string;
    connectionId: string;
    source: 'ical' | 'csv';
    items: readonly SourceEventItem[];
    cancelRefs?: readonly string[];
    now: Date;
  },
): Promise<UpsertResult> {
  const result: UpsertResult = { created: 0, updated: 0, cancelled: 0, examStudentIds: [] };
  const exams = new Set<string>();
  const existing = new Map(
    (
      await tx
        .selectFrom('school_events')
        .select(['id', 'source_ref', 'status', 'subject_id', 'starts_at'])
        .where('family_id', '=', input.familyId)
        .where('connection_id', '=', input.connectionId)
        .execute()
    ).map((r) => [r.source_ref ?? '', r]),
  );

  for (const { event, match } of input.items) {
    const fields = {
      type: event.type,
      title: event.title,
      description: event.description ?? null,
      starts_at: event.startsAt,
      ends_at: event.endsAt ?? null,
      all_day: event.allDay,
      topic_labels: match.topicLabels,
      last_synced_at: input.now,
    };
    const prev = existing.get(event.sourceRef);
    let eventId: string;
    if (!prev) {
      const row = await tx
        .insertInto('school_events')
        .values({
          ...fields,
          family_id: input.familyId,
          connection_id: input.connectionId,
          source: input.source,
          source_ref: event.sourceRef,
          subject_id: match.subjectId,
          status: match.status,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      eventId = row.id;
      result.created++;
      await setEventStudents(tx, input.familyId, eventId, match.studentIds);
      await setEventTopics(tx, input.familyId, eventId, match.topicIds);
      if (event.type === 'exam') match.studentIds.forEach((s) => exams.add(s));
    } else {
      eventId = prev.id;
      const subjectId = match.subjectId ?? prev.subject_id;
      const status = prev.status === 'confirmed' ? 'confirmed' : statusFor(event.type, subjectId);
      await tx
        .updateTable('school_events')
        .set({ ...fields, subject_id: subjectId, status })
        .where('family_id', '=', input.familyId)
        .where('id', '=', eventId)
        .execute();
      result.updated++;
      if (match.explicitStudents) {
        await setEventStudents(tx, input.familyId, eventId, match.studentIds);
      }
      await setEventTopics(tx, input.familyId, eventId, match.topicIds, 'add');
      const moved = prev.starts_at.getTime() !== event.startsAt.getTime();
      if (event.type === 'exam' && (moved || prev.status === 'cancelled')) {
        const targets = await tx
          .selectFrom('school_event_students')
          .select('student_id')
          .where('family_id', '=', input.familyId)
          .where('event_id', '=', eventId)
          .execute();
        targets.forEach((t) => exams.add(t.student_id));
      }
    }
  }

  const cancelRefs = input.cancelRefs ?? [];
  if (cancelRefs.length > 0) {
    const res = await tx
      .updateTable('school_events')
      .set({ status: 'cancelled', last_synced_at: input.now })
      .where('family_id', '=', input.familyId)
      .where('connection_id', '=', input.connectionId)
      .where('source_ref', 'in', [...cancelRefs])
      .where('status', '<>', 'cancelled')
      .executeTakeFirst();
    result.cancelled = Number(res.numUpdatedRows);
  }
  result.examStudentIds = [...exams];
  return result;
}
