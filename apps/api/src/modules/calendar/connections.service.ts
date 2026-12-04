// Calendar connections (iCal URL) [BE-CAL-01] [BE-CAL-03] [DB-34]. The private URL is stored
// only encrypted in integration_secrets; `calendar_connections.config` holds non-secret settings.
import { CalendarSourceError, normalizeIcalUrl } from '@tutoria/calendar';
import {
  CalendarSyncErrorCode,
  type CalendarConnection,
  type CreateCalendarConnectionRequest,
} from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import { z } from 'zod';
import type { ApiDeps } from '../../deps.ts';
import type { GuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { hasConsent } from '../consents/pending.ts';
import { currentConsents } from '../consents/repo.ts';
import { requestPlanRegeneration } from '../planner/triggers.ts';
import { deleteConnectionSecret, storeConnectionSecret } from './privileged/secrets.ts';
import type { Tx } from './repo.ts';

/** Non-secret connection settings (`calendar_connections.config`). */
export const ConnectionConfig = z
  .object({ studentIds: z.array(z.guid()).default([]) })
  .catch({ studentIds: [] });
export type ConnectionConfig = z.infer<typeof ConnectionConfig>;

interface ConnectionRow {
  id: string;
  provider: CalendarConnection['provider'];
  label: string;
  status: CalendarConnection['status'];
  config: unknown;
  last_synced_at: Date | null;
  last_error: string | null;
  created_at: Date;
}

export function toConnection(r: ConnectionRow): CalendarConnection {
  return {
    id: r.id,
    provider: r.provider,
    label: r.label,
    status: r.status,
    studentIds: ConnectionConfig.parse(r.config).studentIds,
    lastSyncedAt: r.last_synced_at?.toISOString() ?? null,
    lastError:
      r.last_error === null
        ? null
        : (CalendarSyncErrorCode.safeParse(r.last_error).data ?? 'internal'),
    createdAt: r.created_at.toISOString(),
  };
}

function selectConnections(tx: Tx, familyId: string) {
  return tx
    .selectFrom('calendar_connections')
    .select([
      'id',
      'provider',
      'label',
      'status',
      'config',
      'last_synced_at',
      'last_error',
      'created_at',
    ])
    .where('family_id', '=', familyId);
}

/** BE-CAL-01: connecting a calendar needs the family's `calendar_access` consent. */
async function requireCalendarConsent(tx: Tx): Promise<void> {
  if (!hasConsent(await currentConsents(tx), 'calendar_access', null)) {
    throw new AppError('CONSENT_REQUIRED', undefined, 'calendar_access consent required', {
      consent: 'calendar_access',
      studentId: null,
    });
  }
}

export function listConnections(api: ApiDeps, auth: GuardianAuth): Promise<CalendarConnection[]> {
  return withUserContext(api.db, auth.claims, async (tx) =>
    (await selectConnections(tx, auth.familyId).orderBy('created_at').execute()).map(toConnection),
  );
}

/** `POST /v1/calendar-connections` (ical_url). Queues the first sync. */
export async function createConnection(
  api: ApiDeps,
  auth: GuardianAuth,
  body: CreateCalendarConnectionRequest,
): Promise<CalendarConnection> {
  let url: URL;
  try {
    url = normalizeIcalUrl(body.url);
  } catch (err) {
    if (err instanceof CalendarSourceError) {
      throw new AppError('VALIDATION', undefined, 'Invalid calendar URL', [
        { path: ['url'], code: 'invalid_url' },
      ]);
    }
    throw err;
  }
  const connection = await withUserContext(api.db, auth.claims, async (tx) => {
    await requireCalendarConsent(tx);
    if (body.studentIds) {
      const found = await tx
        .selectFrom('students')
        .select('id')
        .where('family_id', '=', auth.familyId)
        .where('id', 'in', body.studentIds)
        .execute();
      if (found.length !== new Set(body.studentIds).size) {
        throw new AppError('VALIDATION', undefined, 'Unknown reference', [
          { path: ['studentIds'], code: 'unknown_reference' },
        ]);
      }
    }
    const row = await tx
      .insertInto('calendar_connections')
      .values({
        family_id: auth.familyId,
        provider: 'ical_url',
        label: body.label,
        config: JSON.stringify({ studentIds: body.studentIds ?? [] }),
        created_by: auth.profileId,
      })
      .returning(['id'])
      .executeTakeFirstOrThrow();
    return (await selectConnections(tx, auth.familyId).where('id', '=', row.id).execute())[0];
  });
  if (!connection) throw new AppError('INTERNAL');
  try {
    await storeConnectionSecret(api.db, api.secrets, {
      familyId: auth.familyId,
      connectionId: connection.id,
      plaintext: url.toString(),
    });
  } catch (err) {
    // Compensate: no connection without its secret.
    await withUserContext(api.db, auth.claims, (tx) =>
      tx
        .deleteFrom('calendar_connections')
        .where('family_id', '=', auth.familyId)
        .where('id', '=', connection.id)
        .execute(),
    );
    throw err;
  }
  await queueSync(api, auth.familyId, connection.id);
  api.logger.info({ familyId: auth.familyId, connectionId: connection.id }, 'calendar connected');
  return toConnection(connection);
}

async function queueSync(api: ApiDeps, familyId: string, connectionId: string): Promise<void> {
  await api.jobs.send(
    'calendar.sync',
    { familyId, connectionId },
    { singletonKey: `calendar:${connectionId}` },
  );
}

/** `POST /v1/calendar-connections/:id/sync`: on-demand sync (BE-CAL-03), runs in the worker. */
export async function requestSync(
  api: ApiDeps,
  auth: GuardianAuth,
  connectionId: string,
): Promise<void> {
  const connection = await withUserContext(api.db, auth.claims, async (tx) => {
    await requireCalendarConsent(tx);
    return selectConnections(tx, auth.familyId).where('id', '=', connectionId).executeTakeFirst();
  });
  if (!connection) throw new AppError('NOT_FOUND');
  if (connection.provider !== 'ical_url') {
    throw new AppError('CONFLICT', undefined, 'Connection cannot be synced', {
      reason: 'not_syncable',
    });
  }
  await queueSync(api, auth.familyId, connectionId);
}

/**
 * `DELETE /v1/calendar-connections/:id`: removes the connection, its secret and the events it
 * brought (they cascade to their student/topic links). Students with removed exams get a new plan.
 */
export async function deleteConnection(
  api: ApiDeps,
  auth: GuardianAuth,
  connectionId: string,
): Promise<void> {
  const examStudents = await withUserContext(api.db, auth.claims, async (tx) => {
    const found = await selectConnections(tx, auth.familyId)
      .where('id', '=', connectionId)
      .executeTakeFirst();
    if (!found) throw new AppError('NOT_FOUND');
    const students = await tx
      .selectFrom('school_events as e')
      .innerJoin('school_event_students as s', 's.event_id', 'e.id')
      .select('s.student_id')
      .distinct()
      .where('e.family_id', '=', auth.familyId)
      .where('e.connection_id', '=', connectionId)
      .where('e.type', '=', 'exam')
      .where('e.status', '<>', 'cancelled')
      .execute();
    await tx
      .deleteFrom('school_events')
      .where('family_id', '=', auth.familyId)
      .where('connection_id', '=', connectionId)
      .execute();
    await tx
      .deleteFrom('calendar_connections')
      .where('family_id', '=', auth.familyId)
      .where('id', '=', connectionId)
      .execute();
    return students.map((s) => s.student_id);
  });
  await deleteConnectionSecret(api.db, { familyId: auth.familyId, connectionId });
  await requestPlanRegeneration(api.jobs, {
    familyId: auth.familyId,
    studentIds: examStudents,
    reason: 'exam_event',
  });
  api.logger.info({ familyId: auth.familyId, connectionId }, 'calendar disconnected');
}
