// `calendar.sync` and `calendar.sync.due` [BE-CAL-02] [BE-CAL-03] (specs/backend.md §14).
// Service role, always filtered by family_id (DB-04). Idempotent: upsert by
// (connection_id, source_ref); running twice yields the same events.
import { CalendarSourceError, expansionWindow, planSync } from '@tutoria/calendar';
import { withServiceRole } from '@tutoria/db/service';
import { CalendarSyncJob } from '../lib/jobs.ts';
import { safeErrorFields } from '../lib/logger.ts';
import { acceptedSubject } from '../modules/calendar/classifier.ts';
import { ConnectionConfig } from '../modules/calendar/connections.service.ts';
import { matchEvent, statusFor } from '../modules/calendar/matching.ts';
import { readConnectionSecret } from '../modules/calendar/privileged/secrets.ts';
import { loadCatalog, upsertSourceEvents } from '../modules/calendar/repo.ts';
import { requestPlanRegeneration } from '../modules/planner/triggers.ts';
import type { WorkerDeps } from './deps.ts';

/** BE-CAL-03: iCal URL connections are synced every 6 h. */
export const SYNC_INTERVAL_MS = 6 * 3_600_000;

export type CalendarSyncOutcome =
  | { status: 'skipped' }
  | { status: 'error'; code: string }
  | { status: 'ok'; created: number; updated: number; cancelled: number };

async function markError(
  deps: WorkerDeps,
  familyId: string,
  connectionId: string,
  code: string,
): Promise<CalendarSyncOutcome> {
  await withServiceRole(deps.db, { actor: 'worker', familyId, reason: 'calendar.sync' }, (tx) =>
    tx
      .updateTable('calendar_connections')
      .set({ status: 'error', last_error: code })
      .where('family_id', '=', familyId)
      .where('id', '=', connectionId)
      .execute(),
  );
  deps.logger.warn({ familyId, connectionId, code }, 'calendar sync failed');
  return { status: 'error', code };
}

export async function runCalendarSync(
  deps: WorkerDeps,
  raw: unknown,
): Promise<CalendarSyncOutcome> {
  const { familyId, connectionId } = CalendarSyncJob.parse(raw);
  const scope = { actor: 'worker', familyId, reason: 'calendar.sync' } as const;
  const conn = await withServiceRole(deps.db, scope, (tx) =>
    tx
      .selectFrom('calendar_connections as c')
      .innerJoin('families as f', 'f.id', 'c.family_id')
      .select(['c.id', 'c.provider', 'c.status', 'c.config', 'f.timezone'])
      .where('c.family_id', '=', familyId)
      .where('c.id', '=', connectionId)
      .executeTakeFirst(),
  );
  if (!conn || conn.provider !== 'ical_url' || conn.status === 'disabled') {
    return { status: 'skipped' };
  }

  let url: string | null;
  try {
    url = await readConnectionSecret(deps.db, deps.secrets, { familyId, connectionId });
  } catch (err) {
    deps.logger.error({ familyId, connectionId, ...safeErrorFields(err) }, 'secret unreadable');
    url = null;
  }
  if (url === null) return markError(deps, familyId, connectionId, 'secret_unavailable');

  const now = deps.now();
  let preview;
  try {
    preview = await deps.calendar.ical_url.preview({
      provider: 'ical_url',
      timezone: conn.timezone,
      url,
    });
  } catch (err) {
    if (err instanceof CalendarSourceError) {
      const code =
        err.code === 'invalid_input' || err.code === 'invalid_timezone' ? 'internal' : err.code;
      return markError(deps, familyId, connectionId, code);
    }
    throw err;
  }
  // A broken feed must not cancel every event: file-level errors abort the sync.
  if (preview.errors.some((e) => e.row === null)) {
    return markError(deps, familyId, connectionId, 'invalid_ics');
  }
  const incoming = preview.items.map((i) => ({ row: i.row, event: i.event }));

  const result = await withServiceRole(deps.db, scope, async (tx) => {
    const catalog = await loadCatalog(tx, familyId);
    const existing = await tx
      .selectFrom('school_events')
      .select(['source_ref', 'status', 'starts_at', 'subject_id'])
      .where('family_id', '=', familyId)
      .where('connection_id', '=', connectionId)
      .execute();
    const known = new Map(existing.map((e) => [e.source_ref ?? '', e]));

    // BE-CAL-03: AI subject detection only for new events that need a subject.
    if (deps.classifier) {
      const subjects = (await tx.selectFrom('subjects').select(['code', 'name_es']).execute()).map(
        (s) => ({ code: s.code, name: s.name_es }),
      );
      for (const item of incoming) {
        const e = item.event;
        if (e.subjectCode !== undefined || known.has(e.sourceRef)) continue;
        if (statusFor(e.type, null) === 'confirmed') continue;
        try {
          const code = acceptedSubject(
            await deps.classifier.classify({ familyId, title: e.title, subjects }),
          );
          if (code !== null) item.event = { ...e, subjectCode: code };
        } catch (err) {
          // Budget exhausted or AI unavailable: the event stays `proposed`.
          deps.logger.warn({ familyId, connectionId, ...safeErrorFields(err) }, 'classify failed');
        }
      }
    }

    const configured = ConnectionConfig.parse(conn.config).studentIds;
    const defaultStudentIds =
      configured.length > 0 ? configured : catalog.students.map((s) => s.id);
    const plan = planSync(
      existing.map((e) => ({
        sourceRef: e.source_ref ?? '',
        status: e.status,
        startsAt: e.starts_at,
      })),
      incoming.map((i) => i.event),
      { cancelFrom: expansionWindow(now).from },
    );
    const upsert = await upsertSourceEvents(tx, {
      familyId,
      connectionId,
      source: 'ical',
      items: incoming.map((i) => ({
        event: i.event,
        match: matchEvent(i.event, catalog, { row: i.row, defaultStudentIds }),
      })),
      cancelRefs: plan.cancel,
      now,
    });
    await tx
      .updateTable('calendar_connections')
      .set({ status: 'active', last_error: null, last_synced_at: now })
      .where('family_id', '=', familyId)
      .where('id', '=', connectionId)
      .execute();
    return upsert;
  });

  await requestPlanRegeneration(deps.jobs, {
    familyId,
    studentIds: result.examStudentIds,
    reason: 'exam_event',
  });
  deps.logger.info(
    {
      familyId,
      connectionId,
      created: result.created,
      updated: result.updated,
      cancelled: result.cancelled,
    },
    'calendar synced',
  );
  return {
    status: 'ok',
    created: result.created,
    updated: result.updated,
    cancelled: result.cancelled,
  };
}

/** Cron: queue a sync for every ical_url connection not synced in the last 6 h. */
export async function runCalendarSyncDue(deps: WorkerDeps): Promise<number> {
  const cutoff = new Date(deps.now().getTime() - SYNC_INTERVAL_MS);
  const due = await withServiceRole(
    deps.db,
    { actor: 'worker', familyId: null, reason: 'calendar.sync.due' },
    (tx) =>
      tx
        .selectFrom('calendar_connections')
        .select(['id', 'family_id'])
        .where('provider', '=', 'ical_url')
        .where('status', '<>', 'disabled')
        .where((eb) => eb.or([eb('last_synced_at', 'is', null), eb('last_synced_at', '<', cutoff)]))
        .orderBy('last_synced_at', (ob) => ob.asc().nullsFirst())
        .limit(1000)
        .execute(),
  );
  for (const c of due) {
    await deps.jobs.send(
      'calendar.sync',
      { familyId: c.family_id, connectionId: c.id },
      { singletonKey: `calendar:${c.id}` },
    );
  }
  return due.length;
}
