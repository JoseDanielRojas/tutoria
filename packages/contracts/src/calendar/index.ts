// M2 school calendar (specs/backend.md §4 Calendar, §11 BE-CAL-01..04).
// Contract change: reviewed by both developers (CLAUDE.md).
import { z } from 'zod';
import { Id, IsoDate, IsoDateTime } from '../m1/common.ts';

/** DB `event_type`. */
export const SchoolEventType = z.enum([
  'exam',
  'assignment',
  'project',
  'holiday',
  'meeting',
  'activity',
  'notice',
]);
export type SchoolEventType = z.infer<typeof SchoolEventType>;

/** DB `event_status`: `proposed` events wait for the guardian's confirmation (BE-CAL-03). */
export const SchoolEventStatus = z.enum(['proposed', 'confirmed', 'cancelled']);
export type SchoolEventStatus = z.infer<typeof SchoolEventStatus>;

/** DB `event_source`. */
export const SchoolEventSource = z.enum(['manual', 'ical', 'csv', 'cloudcampus', 'email']);
export type SchoolEventSource = z.infer<typeof SchoolEventSource>;

const Title = z.string().trim().min(1).max(200);
const Description = z.string().max(2000);
/** An evaluated topic ("tema") typed as text that does not match a student topic yet. */
const TopicLabel = z.string().trim().min(1).max(200);

/** A school event as returned by the API (BE-CAL-02). */
export const SchoolEvent = z.object({
  id: Id,
  type: SchoolEventType,
  title: z.string(),
  description: z.string().nullable(),
  subjectId: Id.nullable(),
  startsAt: IsoDateTime,
  endsAt: IsoDateTime.nullable(),
  allDay: z.boolean(),
  status: SchoolEventStatus,
  source: SchoolEventSource,
  connectionId: Id.nullable(),
  /** Students the event applies to (`school_event_students`). */
  studentIds: z.array(Id),
  /** Evaluated topics (`school_event_topics`). A student only sees their own topics. */
  topicIds: z.array(Id),
  topicLabels: z.array(z.string()),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type SchoolEvent = z.infer<typeof SchoolEvent>;

export const SchoolEventList = z.object({ events: z.array(SchoolEvent) });
export type SchoolEventList = z.infer<typeof SchoolEventList>;

/** Longest range for an events query: about one school year. */
export const MAX_EVENT_RANGE_DAYS = 400;

const rangeOk = (v: { from: string; to: string }) => {
  const ms = Date.parse(v.to) - Date.parse(v.from);
  return ms >= 0 && ms <= MAX_EVENT_RANGE_DAYS * 86_400_000;
};

/** `GET /v1/students/:id/events?from&to` (merged view for one student). */
export const EventRangeQuery = z
  .object({ from: IsoDateTime, to: IsoDateTime })
  .strict()
  .refine(rangeOk, 'Invalid range');
export type EventRangeQuery = z.infer<typeof EventRangeQuery>;

/** `GET /v1/events?from&to&studentId?` (guardian family calendar, optional student filter). */
export const FamilyEventsQuery = z
  .object({ from: IsoDateTime, to: IsoDateTime, studentId: Id.optional() })
  .strict()
  .refine(rangeOk, 'Invalid range');
export type FamilyEventsQuery = z.infer<typeof FamilyEventsQuery>;

/**
 * `POST /v1/events` (manual event, guardian). Without `studentIds` the event applies to every
 * student of the family. `topicIds` must be topics of the targeted students.
 */
export const CreateEventRequest = z
  .object({
    type: SchoolEventType,
    title: Title,
    description: Description.optional(),
    subjectId: Id.nullable().optional(),
    startsAt: IsoDateTime,
    endsAt: IsoDateTime.nullable().optional(),
    allDay: z.boolean().optional(),
    studentIds: z.array(Id).min(1).max(20).optional(),
    topicIds: z.array(Id).max(50).optional(),
    topicLabels: z.array(TopicLabel).max(50).optional(),
  })
  .strict()
  .refine((v) => !v.endsAt || Date.parse(v.endsAt) >= Date.parse(v.startsAt), {
    message: 'endsAt before startsAt',
    path: ['endsAt'],
  });
export type CreateEventRequest = z.infer<typeof CreateEventRequest>;

/** `PATCH /v1/events/:id`. `status` confirms a `proposed` event or cancels one. */
export const UpdateEventRequest = z
  .object({
    type: SchoolEventType,
    title: Title,
    description: Description.nullable(),
    subjectId: Id.nullable(),
    startsAt: IsoDateTime,
    endsAt: IsoDateTime.nullable(),
    allDay: z.boolean(),
    status: z.enum(['confirmed', 'cancelled']),
    studentIds: z.array(Id).min(1).max(20),
    topicIds: z.array(Id).max(50),
    topicLabels: z.array(TopicLabel).max(50),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'Empty update');
export type UpdateEventRequest = z.infer<typeof UpdateEventRequest>;

// ---------------------------------------------------------------------------
// Calendar connections (iCal URL) [BE-CAL-01] [BE-CAL-03]
// ---------------------------------------------------------------------------

export const CalendarProviderKind = z.enum([
  'manual',
  'ical_url',
  'ical_file',
  'csv_file',
  'cloudcampus',
]);
export type CalendarProviderKind = z.infer<typeof CalendarProviderKind>;

/** Why the last sync failed (codes only; the app maps them to Spanish text). */
export const CalendarSyncErrorCode = z.enum([
  'invalid_url',
  'fetch_failed',
  'fetch_too_large',
  'fetch_timeout',
  'invalid_ics',
  'secret_unavailable',
  'internal',
]);
export type CalendarSyncErrorCode = z.infer<typeof CalendarSyncErrorCode>;

/** A calendar connection. The private iCal URL is a secret and is never returned. */
export const CalendarConnection = z.object({
  id: Id,
  provider: CalendarProviderKind,
  label: z.string(),
  status: z.enum(['active', 'error', 'disabled']),
  /** Students the connection's events apply to; empty = every student. */
  studentIds: z.array(Id),
  lastSyncedAt: IsoDateTime.nullable(),
  lastError: CalendarSyncErrorCode.nullable(),
  createdAt: IsoDateTime,
});
export type CalendarConnection = z.infer<typeof CalendarConnection>;

export const CalendarConnectionList = z.object({ connections: z.array(CalendarConnection) });
export type CalendarConnectionList = z.infer<typeof CalendarConnectionList>;

/**
 * `POST /v1/calendar-connections` (guardian; requires the `calendar_access` consent). The URL is
 * stored only encrypted in `integration_secrets` (DB-34). `https://` or `webcal://`.
 */
export const CreateCalendarConnectionRequest = z
  .object({
    provider: z.literal('ical_url'),
    label: z.string().trim().min(1).max(80),
    url: z.string().trim().min(10).max(2000),
    studentIds: z.array(Id).min(1).max(20).optional(),
  })
  .strict();
export type CreateCalendarConnectionRequest = z.infer<typeof CreateCalendarConnectionRequest>;

/** `POST /v1/calendar-connections/:id/sync` response (202): the sync job is queued. */
export const CalendarSyncQueued = z.object({ queued: z.literal(true) });
export type CalendarSyncQueued = z.infer<typeof CalendarSyncQueued>;

// ---------------------------------------------------------------------------
// File imports (.ics / CSV template) with preview → confirm [BE-CAL-04]
// ---------------------------------------------------------------------------

/** Issue codes of an import preview (mirror of `IMPORT_ISSUE_CODES` in packages/calendar). */
export const ImportIssueCode = z.enum([
  'empty_file',
  'file_too_large',
  'too_many_rows',
  'missing_columns',
  'invalid_ics',
  'no_events',
  'invalid_row',
  'missing_date',
  'invalid_date',
  'invalid_time',
  'missing_type',
  'unknown_type',
  'missing_title',
  'title_too_long',
  'missing_uid',
  'subject_not_recognized',
  'duplicate',
  'unknown_timezone',
  'recurrence_truncated',
  'text_truncated',
  // API-side matching warnings
  'student_not_recognized',
  'topic_not_matched',
]);
export type ImportIssueCode = z.infer<typeof ImportIssueCode>;

/** `row`: 1-based CSV line (header = 1) or VEVENT index; null for file-level issues. */
export const ImportIssue = z.object({
  row: z.number().int().nullable(),
  code: ImportIssueCode,
  field: z.string().optional(),
});
export type ImportIssue = z.infer<typeof ImportIssue>;

export const CalendarImportFormat = z.enum(['ics', 'csv']);
export type CalendarImportFormat = z.infer<typeof CalendarImportFormat>;

/** Largest inline file accepted (the .ics limit; CSV files are limited to 1 MB). */
export const MAX_IMPORT_CONTENT_CHARS = 5_000_000;

/**
 * `POST /v1/calendar-imports` (guardian): reads the file and returns a preview; nothing is
 * written to the calendar until `POST /v1/calendar-imports/:id/confirm`. The file comes from an
 * upload (`uploadId` from `POST /v1/uploads`) or inline as text (`content`). Exactly one.
 */
export const CreateCalendarImportRequest = z
  .object({
    format: CalendarImportFormat,
    uploadId: Id.optional(),
    content: z.string().min(1).max(MAX_IMPORT_CONTENT_CHARS).optional(),
    label: z.string().trim().min(1).max(80).optional(),
  })
  .strict()
  .refine((v) => (v.uploadId === undefined) !== (v.content === undefined), {
    message: 'Exactly one of uploadId or content',
    path: ['content'],
  });
export type CreateCalendarImportRequest = z.infer<typeof CreateCalendarImportRequest>;

/** One event of the preview, already matched to subject, students and topics. */
export const CalendarImportItem = z.object({
  /** Position in `items`; used to exclude rows at confirm. */
  index: z.number().int().min(0),
  row: z.number().int().nullable(),
  type: SchoolEventType,
  title: z.string(),
  startsAt: IsoDateTime,
  endsAt: IsoDateTime.nullable(),
  allDay: z.boolean(),
  subjectId: Id.nullable(),
  studentIds: z.array(Id),
  topicIds: z.array(Id),
  topicLabels: z.array(z.string()),
  /** `proposed` when the subject of an exam/assignment/project could not be detected. */
  status: z.enum(['proposed', 'confirmed']),
});
export type CalendarImportItem = z.infer<typeof CalendarImportItem>;

export const CalendarImportPreview = z.object({
  id: Id,
  format: CalendarImportFormat,
  label: z.string(),
  status: z.enum(['preview', 'confirmed']),
  expiresAt: IsoDateTime,
  items: z.array(CalendarImportItem),
  errors: z.array(ImportIssue),
  warnings: z.array(ImportIssue),
});
export type CalendarImportPreview = z.infer<typeof CalendarImportPreview>;

/** `POST /v1/calendar-imports/:id/confirm`: writes the preview's events (minus excluded rows). */
export const ConfirmCalendarImportRequest = z
  .object({ excludeIndexes: z.array(z.number().int().min(0)).max(5000).optional() })
  .strict();
export type ConfirmCalendarImportRequest = z.infer<typeof ConfirmCalendarImportRequest>;

export const ConfirmCalendarImportResponse = z.object({
  importId: Id,
  connectionId: Id,
  created: z.number().int(),
  updated: z.number().int(),
});
export type ConfirmCalendarImportResponse = z.infer<typeof ConfirmCalendarImportResponse>;

// ---------------------------------------------------------------------------
// School terms
// ---------------------------------------------------------------------------

export const SchoolTerm = z.object({
  id: Id,
  name: z.string(),
  schoolId: Id.nullable(),
  startsOn: IsoDate,
  endsOn: IsoDate,
});
export type SchoolTerm = z.infer<typeof SchoolTerm>;

export const SchoolTermList = z.object({ terms: z.array(SchoolTerm) });
export type SchoolTermList = z.infer<typeof SchoolTermList>;

/** `POST /v1/school-terms` (guardian). */
export const CreateSchoolTermRequest = z
  .object({
    name: z.string().trim().min(1).max(80),
    schoolId: Id.nullable().optional(),
    startsOn: IsoDate,
    endsOn: IsoDate,
  })
  .strict()
  .refine((v) => v.endsOn >= v.startsOn, { message: 'endsOn before startsOn', path: ['endsOn'] });
export type CreateSchoolTermRequest = z.infer<typeof CreateSchoolTermRequest>;
