// School events: manual CRUD and the merged per-student view [BE-CAL-02] [DB-21].
import type {
  CreateEventRequest,
  EventRangeQuery,
  FamilyEventsQuery,
  SchoolEvent,
  UpdateEventRequest,
} from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import type { ApiDeps } from '../../deps.ts';
import type { AuthContext, GuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { PG, pgErrorCode } from '../../lib/pg-errors.ts';
import { requireStudentConsents } from '../consents/service.ts';
import { requestPlanRegeneration } from '../planner/triggers.ts';
import { loadEvents, setEventStudents, setEventTopics, type Tx } from './repo.ts';

function invalidReference(): AppError {
  return new AppError('VALIDATION', undefined, 'Unknown reference', [
    { path: [], code: 'unknown_reference' },
  ]);
}

function mapWriteError(err: unknown): never {
  if (pgErrorCode(err) === PG.foreignKeyViolation) throw invalidReference();
  throw err;
}

/** A student of the caller: guardians any student of the family, students only themselves. */
export async function assertStudentAccess(
  api: ApiDeps,
  auth: AuthContext,
  studentId: string,
): Promise<{ familyId: string; claims: GuardianAuth['claims'] }> {
  if (auth.kind === 'student') {
    if (auth.studentId !== studentId) throw new AppError('NOT_FOUND');
    await requireStudentConsents(api, auth.familyId, studentId, ['minor_profile']);
    return { familyId: auth.familyId, claims: auth.claims };
  }
  if (auth.kind !== 'guardian') throw new AppError('FORBIDDEN');
  const found = await withUserContext(api.db, auth.claims, (tx) =>
    tx.selectFrom('students').select('id').where('id', '=', studentId).executeTakeFirst(),
  );
  if (!found) throw new AppError('NOT_FOUND');
  await requireStudentConsents(api, auth.familyId, studentId, ['minor_profile']);
  return { familyId: auth.familyId, claims: auth.claims };
}

/** `GET /v1/students/:id/events?from&to`: events targeted at the student (all sources). */
export async function listStudentEvents(
  api: ApiDeps,
  auth: AuthContext,
  studentId: string,
  range: EventRangeQuery,
): Promise<SchoolEvent[]> {
  const { familyId, claims } = await assertStudentAccess(api, auth, studentId);
  const events = await withUserContext(api.db, claims, (tx) =>
    loadEvents(tx, { familyId, studentId, from: new Date(range.from), to: new Date(range.to) }),
  );
  // Students only see confirmed events; guardians also see `proposed` ones to confirm them.
  return auth.kind === 'student' ? events.filter((e) => e.status === 'confirmed') : events;
}

/** `GET /v1/events?from&to&studentId?` (guardian family calendar). */
export function listFamilyEvents(
  api: ApiDeps,
  auth: GuardianAuth,
  query: FamilyEventsQuery,
): Promise<SchoolEvent[]> {
  return withUserContext(api.db, auth.claims, (tx) =>
    loadEvents(tx, {
      familyId: auth.familyId,
      from: new Date(query.from),
      to: new Date(query.to),
      ...(query.studentId === undefined ? {} : { studentId: query.studentId }),
    }),
  );
}

async function allStudentIds(tx: Tx, familyId: string): Promise<string[]> {
  const rows = await tx
    .selectFrom('students')
    .select('id')
    .where('family_id', '=', familyId)
    .execute();
  return rows.map((r) => r.id);
}

/** `topicIds` must be topics of the targeted students. */
async function assertTopicsOf(
  tx: Tx,
  familyId: string,
  topicIds: readonly string[],
  studentIds: readonly string[],
): Promise<void> {
  const unique = [...new Set(topicIds)];
  if (unique.length === 0) return;
  if (studentIds.length === 0) throw invalidReference();
  const rows = await tx
    .selectFrom('topics')
    .select('id')
    .where('family_id', '=', familyId)
    .where('id', 'in', unique)
    .where('student_id', 'in', [...studentIds])
    .execute();
  if (rows.length !== unique.length) throw invalidReference();
}

async function getEventTx(tx: Tx, familyId: string, id: string): Promise<SchoolEvent> {
  const event = (await loadEvents(tx, { familyId, ids: [id], includeCancelled: true }))[0];
  if (!event) throw new AppError('NOT_FOUND');
  return event;
}

/** `POST /v1/events`: manual event (BE-CAL-01 `manual` adapter); exams trigger BE-PLN-05. */
export async function createEvent(
  api: ApiDeps,
  auth: GuardianAuth,
  body: CreateEventRequest,
): Promise<SchoolEvent> {
  const event = await withUserContext(api.db, auth.claims, async (tx) => {
    const studentIds = body.studentIds ?? (await allStudentIds(tx, auth.familyId));
    await assertTopicsOf(tx, auth.familyId, body.topicIds ?? [], studentIds);
    const row = await tx
      .insertInto('school_events')
      .values({
        family_id: auth.familyId,
        source: 'manual',
        type: body.type,
        title: body.title,
        description: body.description ?? null,
        subject_id: body.subjectId ?? null,
        starts_at: body.startsAt,
        ends_at: body.endsAt ?? null,
        all_day: body.allDay ?? false,
        status: 'confirmed',
        topic_labels: body.topicLabels ?? [],
      })
      .returning('id')
      .executeTakeFirstOrThrow()
      .catch(mapWriteError);
    await setEventStudents(tx, auth.familyId, row.id, studentIds).catch(mapWriteError);
    await setEventTopics(tx, auth.familyId, row.id, body.topicIds ?? []);
    return getEventTx(tx, auth.familyId, row.id);
  });
  if (event.type === 'exam') {
    await requestPlanRegeneration(api.jobs, {
      familyId: auth.familyId,
      studentIds: event.studentIds,
      reason: 'exam_event',
    });
  }
  api.logger.info({ familyId: auth.familyId, eventId: event.id }, 'event created');
  return event;
}

/** `PATCH /v1/events/:id`: edit, confirm a `proposed` event, or cancel. */
export async function updateEvent(
  api: ApiDeps,
  auth: GuardianAuth,
  id: string,
  body: UpdateEventRequest,
): Promise<SchoolEvent> {
  const { before, after } = await withUserContext(api.db, auth.claims, async (tx) => {
    const before = await getEventTx(tx, auth.familyId, id);
    const studentIds = body.studentIds ?? before.studentIds;
    const topicIds = body.topicIds ?? before.topicIds;
    const startsAt = body.startsAt ?? before.startsAt;
    const endsAt = body.endsAt === undefined ? before.endsAt : body.endsAt;
    if (endsAt !== null && Date.parse(endsAt) < Date.parse(startsAt)) {
      throw new AppError('VALIDATION', undefined, 'endsAt before startsAt', [
        { path: ['endsAt'], code: 'custom' },
      ]);
    }
    if (body.topicIds !== undefined || body.studentIds !== undefined) {
      await assertTopicsOf(tx, auth.familyId, topicIds, studentIds);
    }
    const patch = {
      ...(body.type === undefined ? {} : { type: body.type }),
      ...(body.title === undefined ? {} : { title: body.title }),
      ...(body.description === undefined ? {} : { description: body.description }),
      ...(body.subjectId === undefined ? {} : { subject_id: body.subjectId }),
      ...(body.startsAt === undefined ? {} : { starts_at: body.startsAt }),
      ...(body.endsAt === undefined ? {} : { ends_at: body.endsAt }),
      ...(body.allDay === undefined ? {} : { all_day: body.allDay }),
      ...(body.status === undefined ? {} : { status: body.status }),
      ...(body.topicLabels === undefined ? {} : { topic_labels: body.topicLabels }),
    };
    if (Object.keys(patch).length > 0) {
      await tx
        .updateTable('school_events')
        .set(patch)
        .where('family_id', '=', auth.familyId)
        .where('id', '=', id)
        .execute()
        .catch(mapWriteError);
    }
    if (body.studentIds !== undefined) {
      await setEventStudents(tx, auth.familyId, id, studentIds).catch(mapWriteError);
    }
    if (body.topicIds !== undefined) await setEventTopics(tx, auth.familyId, id, topicIds);
    return { before, after: await getEventTx(tx, auth.familyId, id) };
  });
  const examChanged =
    (before.type === 'exam' || after.type === 'exam') &&
    (before.type !== after.type ||
      before.startsAt !== after.startsAt ||
      before.status !== after.status ||
      before.studentIds.join() !== after.studentIds.join() ||
      before.topicIds.join() !== after.topicIds.join());
  if (examChanged) {
    await requestPlanRegeneration(api.jobs, {
      familyId: auth.familyId,
      studentIds: [...new Set([...before.studentIds, ...after.studentIds])],
      reason: 'exam_event',
    });
  }
  return after;
}

/**
 * `DELETE /v1/events/:id`. Manual events are deleted; synced/imported events are marked
 * `cancelled` so the next sync does not bring them back.
 */
export async function deleteEvent(api: ApiDeps, auth: GuardianAuth, id: string): Promise<void> {
  const event = await withUserContext(api.db, auth.claims, async (tx) => {
    const event = await getEventTx(tx, auth.familyId, id);
    if (event.connectionId === null) {
      await tx
        .deleteFrom('school_events')
        .where('family_id', '=', auth.familyId)
        .where('id', '=', id)
        .execute();
    } else {
      await tx
        .updateTable('school_events')
        .set({ status: 'cancelled' })
        .where('family_id', '=', auth.familyId)
        .where('id', '=', id)
        .execute();
    }
    return event;
  });
  if (event.type === 'exam' && event.status !== 'cancelled') {
    await requestPlanRegeneration(api.jobs, {
      familyId: auth.familyId,
      studentIds: event.studentIds,
      reason: 'exam_event',
    });
  }
}
