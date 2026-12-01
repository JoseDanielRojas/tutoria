// .ics / CSV template imports: preview → confirm [BE-CAL-04] [BE-CAL-02].
// The preview stores normalized events (never the file) in `calendar_imports` for 24 h.
import {
  CSV_MAX_BYTES,
  CalendarSourceError,
  ICS_MAX_BYTES,
  NormalizedEvent,
  getCalendarProvider,
  type ImportPreview,
} from '@tutoria/calendar';
import {
  ImportIssue,
  type CalendarImportItem,
  type CalendarImportPreview,
  type ConfirmCalendarImportRequest,
  type ConfirmCalendarImportResponse,
  type CreateCalendarImportRequest,
} from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import { z } from 'zod';
import type { ApiDeps } from '../../deps.ts';
import type { GuardianAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { UploadTooLargeError } from '../../lib/uploads.ts';
import { requestPlanRegeneration } from '../planner/triggers.ts';
import { matchEvent, type MatchCatalog } from './matching.ts';
import { loadCatalog, upsertSourceEvents, type Tx } from './repo.ts';

const PREVIEW_TTL_MS = 24 * 3_600_000;

/** A preview item as stored in `calendar_imports.items` (dates as ISO strings). */
const StoredItem = z.object({
  row: z.number().int().nullable(),
  event: NormalizedEvent.extend({
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date().optional(),
  }),
});
type StoredItem = z.infer<typeof StoredItem>;

const StoredIssues = z.array(ImportIssue).catch([]);

function toIssues(issues: ImportPreview['errors']): ImportIssue[] {
  return issues.flatMap((i) => {
    const parsed = ImportIssue.safeParse(i);
    return parsed.success ? [parsed.data] : [];
  });
}

async function readSource(
  api: ApiDeps,
  auth: GuardianAuth,
  body: CreateCalendarImportRequest,
): Promise<string> {
  const maxBytes = body.format === 'csv' ? CSV_MAX_BYTES : ICS_MAX_BYTES;
  if (body.content !== undefined) {
    if (Buffer.byteLength(body.content, 'utf8') > maxBytes) {
      throw new AppError('VALIDATION', undefined, 'File too large', [
        { path: ['content'], code: 'file_too_large' },
      ]);
    }
    return body.content;
  }
  try {
    const text = await api.uploads.readText({
      familyId: auth.familyId,
      uploadId: body.uploadId ?? '',
      maxBytes,
    });
    if (text === null) {
      throw new AppError('VALIDATION', undefined, 'Unknown upload', [
        { path: ['uploadId'], code: 'unknown_reference' },
      ]);
    }
    return text;
  } catch (err) {
    if (err instanceof UploadTooLargeError) {
      throw new AppError('VALIDATION', undefined, 'File too large', [
        { path: ['uploadId'], code: 'file_too_large' },
      ]);
    }
    throw err;
  }
}

function previewItems(
  stored: readonly StoredItem[],
  catalog: MatchCatalog,
): { items: CalendarImportItem[]; warnings: ImportIssue[] } {
  const allStudents = catalog.students.map((s) => s.id);
  const warnings: ImportIssue[] = [];
  const items = stored.map((s, index): CalendarImportItem => {
    const m = matchEvent(s.event, catalog, { row: s.row, defaultStudentIds: allStudents });
    warnings.push(...m.warnings);
    return {
      index,
      row: s.row,
      type: s.event.type,
      title: s.event.title,
      startsAt: s.event.startsAt.toISOString(),
      endsAt: s.event.endsAt?.toISOString() ?? null,
      allDay: s.event.allDay,
      subjectId: m.subjectId,
      studentIds: m.studentIds,
      topicIds: m.topicIds,
      topicLabels: m.topicLabels,
      status: m.status,
    };
  });
  return { items, warnings };
}

interface ImportRow {
  id: string;
  format: string;
  label: string;
  status: string;
  items: unknown;
  errors: unknown;
  warnings: unknown;
  expires_at: Date;
  connection_id: string | null;
}

function toPreview(row: ImportRow, catalog: MatchCatalog): CalendarImportPreview {
  const stored = z.array(StoredItem).parse(row.items);
  const { items, warnings } = previewItems(stored, catalog);
  return {
    id: row.id,
    format: row.format === 'ics' ? 'ics' : 'csv',
    label: row.label,
    status: row.status === 'confirmed' ? 'confirmed' : 'preview',
    expiresAt: row.expires_at.toISOString(),
    items,
    errors: StoredIssues.parse(row.errors),
    warnings: [...StoredIssues.parse(row.warnings), ...warnings],
  };
}

function selectImport(tx: Tx, familyId: string, id: string) {
  return tx
    .selectFrom('calendar_imports')
    .select([
      'id',
      'format',
      'label',
      'status',
      'items',
      'errors',
      'warnings',
      'expires_at',
      'connection_id',
    ])
    .where('family_id', '=', familyId)
    .where('id', '=', id)
    .executeTakeFirst();
}

/** `POST /v1/calendar-imports`: parse the file and return the preview (nothing is imported). */
export async function createImport(
  api: ApiDeps,
  auth: GuardianAuth,
  body: CreateCalendarImportRequest,
): Promise<CalendarImportPreview> {
  const content = await readSource(api, auth, body);
  return withUserContext(api.db, auth.claims, async (tx) => {
    const family = await tx
      .selectFrom('families')
      .select('timezone')
      .where('id', '=', auth.familyId)
      .executeTakeFirstOrThrow();
    let preview: ImportPreview;
    try {
      preview =
        body.format === 'csv'
          ? await getCalendarProvider('csv_file', { now: api.now }).preview({
              provider: 'csv_file',
              timezone: family.timezone,
              content,
            })
          : await getCalendarProvider('ical_file', { now: api.now }).preview({
              provider: 'ical_file',
              timezone: family.timezone,
              content,
            });
    } catch (err) {
      if (err instanceof CalendarSourceError) {
        throw new AppError('VALIDATION', undefined, 'Unreadable calendar file', [
          { path: ['content'], code: err.code },
        ]);
      }
      throw err;
    }
    const stored: StoredItem[] = preview.items.map((i) => ({ row: i.row, event: i.event }));
    const row = await tx
      .insertInto('calendar_imports')
      .values({
        family_id: auth.familyId,
        format: body.format,
        label: body.label ?? body.format,
        items: JSON.stringify(stored),
        errors: JSON.stringify(toIssues(preview.errors)),
        warnings: JSON.stringify(toIssues(preview.warnings)),
        created_by: auth.profileId,
        expires_at: new Date(api.now().getTime() + PREVIEW_TTL_MS),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const saved = await selectImport(tx, auth.familyId, row.id);
    if (!saved) throw new AppError('INTERNAL');
    api.logger.info(
      { familyId: auth.familyId, importId: row.id, items: stored.length },
      'calendar import previewed',
    );
    return toPreview(saved, await loadCatalog(tx, auth.familyId));
  });
}

/** `GET /v1/calendar-imports/:id`: the preview again (e.g. after the app was closed). */
export function getImport(
  api: ApiDeps,
  auth: GuardianAuth,
  id: string,
): Promise<CalendarImportPreview> {
  return withUserContext(api.db, auth.claims, async (tx) => {
    const row = await selectImport(tx, auth.familyId, id);
    if (!row) throw new AppError('NOT_FOUND');
    return toPreview(row, await loadCatalog(tx, auth.familyId));
  });
}

/**
 * `POST /v1/calendar-imports/:id/confirm`: upserts the events into a file connection of the same
 * provider and label, so re-importing an edited file updates events instead of duplicating them.
 */
export async function confirmImport(
  api: ApiDeps,
  auth: GuardianAuth,
  id: string,
  body: ConfirmCalendarImportRequest,
): Promise<ConfirmCalendarImportResponse> {
  const now = api.now();
  const result = await withUserContext(api.db, auth.claims, async (tx) => {
    const row = await selectImport(tx, auth.familyId, id);
    if (!row) throw new AppError('NOT_FOUND');
    if (row.status !== 'preview') {
      throw new AppError('CONFLICT', undefined, 'Import already confirmed', {
        reason: 'already_confirmed',
      });
    }
    if (row.expires_at.getTime() <= now.getTime()) {
      throw new AppError('CONFLICT', undefined, 'Import preview expired', { reason: 'expired' });
    }
    const provider = row.format === 'ics' ? 'ical_file' : 'csv_file';
    const existing = await tx
      .selectFrom('calendar_connections')
      .select('id')
      .where('family_id', '=', auth.familyId)
      .where('provider', '=', provider)
      .where('label', '=', row.label)
      .orderBy('created_at')
      .executeTakeFirst();
    const connectionId =
      existing?.id ??
      (
        await tx
          .insertInto('calendar_connections')
          .values({
            family_id: auth.familyId,
            provider,
            label: row.label,
            created_by: auth.profileId,
          })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
    const exclude = new Set(body.excludeIndexes ?? []);
    const catalog = await loadCatalog(tx, auth.familyId);
    const allStudents = catalog.students.map((s) => s.id);
    const items = z
      .array(StoredItem)
      .parse(row.items)
      .filter((_, i) => !exclude.has(i))
      .map((s) => ({
        event: s.event,
        match: matchEvent(s.event, catalog, { row: s.row, defaultStudentIds: allStudents }),
      }));
    const upsert = await upsertSourceEvents(tx, {
      familyId: auth.familyId,
      connectionId,
      source: row.format === 'ics' ? 'ical' : 'csv',
      items,
      now,
    });
    await tx
      .updateTable('calendar_imports')
      .set({ status: 'confirmed', confirmed_at: now, connection_id: connectionId })
      .where('family_id', '=', auth.familyId)
      .where('id', '=', id)
      .execute();
    await tx
      .updateTable('calendar_connections')
      .set({ last_synced_at: now, last_error: null, status: 'active' })
      .where('family_id', '=', auth.familyId)
      .where('id', '=', connectionId)
      .execute();
    return { connectionId, ...upsert };
  });
  await requestPlanRegeneration(api.jobs, {
    familyId: auth.familyId,
    studentIds: result.examStudentIds,
    reason: 'exam_event',
  });
  api.logger.info(
    { familyId: auth.familyId, importId: id, created: result.created, updated: result.updated },
    'calendar import confirmed',
  );
  return {
    importId: id,
    connectionId: result.connectionId,
    created: result.created,
    updated: result.updated,
  };
}
