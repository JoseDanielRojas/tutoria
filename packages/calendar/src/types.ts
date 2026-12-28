// Shared types for the calendar adapters [BE-CAL-01] [BE-CAL-02].
import { z } from 'zod';

/** Mirrors the `event_type` enum in supabase/migrations (school_events.type). */
export const EVENT_TYPES = [
  'exam',
  'assignment',
  'project',
  'holiday',
  'meeting',
  'activity',
  'notice',
] as const;
export const EventType = z.enum(EVENT_TYPES);
export type EventType = z.infer<typeof EventType>;

/** Event types that count as student tasks for `listTasks` (homework and projects). */
export const TASK_EVENT_TYPES: readonly EventType[] = ['assignment', 'project'];

export const TITLE_MAX = 200;
export const DESCRIPTION_MAX = 2000;
export const TOPIC_MAX = 200;

/**
 * A school event in UTC, ready to upsert into `school_events` by
 * `(connection_id, source_ref)` [BE-CAL-02].
 * `studentNames` carries the CSV `estudiantes` column; the API matches it to the
 * family's students (`school_event_students`). Absent = every student.
 */
export const NormalizedEvent = z.object({
  sourceRef: z.string().min(1).max(300),
  type: EventType,
  subjectCode: z.string().min(1).optional(),
  title: z.string().min(1).max(TITLE_MAX),
  description: z.string().max(DESCRIPTION_MAX).optional(),
  startsAt: z.date(),
  endsAt: z.date().optional(),
  allDay: z.boolean(),
  topics: z.array(z.string().min(1).max(TOPIC_MAX)).optional(),
  studentNames: z.array(z.string().min(1)).optional(),
});
export type NormalizedEvent = z.infer<typeof NormalizedEvent>;

/** Machine-readable issue codes; the app maps them to Spanish text via packages/i18n. */
export const IMPORT_ISSUE_CODES = [
  // file-level
  'empty_file',
  'file_too_large',
  'too_many_rows',
  'missing_columns',
  'invalid_ics',
  'no_events',
  // row-level errors (row is skipped)
  'invalid_row',
  'missing_date',
  'invalid_date',
  'invalid_time',
  'missing_type',
  'unknown_type',
  'missing_title',
  'title_too_long',
  // row-level warnings (row is kept)
  'missing_uid',
  'subject_not_recognized',
  'duplicate',
  'unknown_timezone',
  'recurrence_truncated',
  'text_truncated',
] as const;
export const ImportIssueCode = z.enum(IMPORT_ISSUE_CODES);
export type ImportIssueCode = z.infer<typeof ImportIssueCode>;

/**
 * A problem found while reading a file, for the import preview [BE-CAL-04].
 * `row` is the 1-based line of the CSV (header = 1) or the 1-based index of the
 * VEVENT in the .ics; null for file-level issues. Never contains file content.
 */
export interface ImportIssue {
  row: number | null;
  code: ImportIssueCode;
  field?: string;
}

export interface PreviewItem {
  row: number | null;
  event: NormalizedEvent;
}

/** Result of reading a source: valid events plus row-level errors and warnings. */
export interface ImportPreview {
  items: PreviewItem[];
  errors: ImportIssue[];
  warnings: ImportIssue[];
}

export interface DateRange {
  from: Date;
  to: Date;
}

/** Window used to expand recurring iCal events. */
export interface ExpansionWindow {
  from: Date;
  to: Date;
}

const timezone = z.string().min(1);

/** Manual event as entered by a guardian; dates are wall-clock in the family timezone. */
export const ManualEventInput = z.object({
  clientRef: z.string().min(1).max(100).optional(),
  type: EventType,
  subjectCode: z.string().min(1).optional(),
  title: z.string().trim().min(1).max(TITLE_MAX),
  description: z.string().max(DESCRIPTION_MAX).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  endTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
  topics: z.array(z.string().trim().min(1).max(TOPIC_MAX)).max(50).optional(),
  studentNames: z.array(z.string().trim().min(1)).max(20).optional(),
});
export type ManualEventInput = z.infer<typeof ManualEventInput>;

/**
 * What an adapter needs to read one `calendar_connections` row. The caller (API or
 * worker) resolves secrets and uploads before calling: `url` comes decrypted from
 * `integration_secrets`, `content` is the uploaded file's text.
 * `timezone` is `families.timezone`.
 */
export const CalendarConnectionInput = z.discriminatedUnion('provider', [
  z.object({
    provider: z.literal('manual'),
    timezone,
    events: z.array(z.unknown()),
  }),
  z.object({ provider: z.literal('ical_url'), timezone, url: z.string().min(1) }),
  z.object({ provider: z.literal('ical_file'), timezone, content: z.string() }),
  z.object({ provider: z.literal('csv_file'), timezone, content: z.string() }),
]);
export type CalendarConnectionInput = z.infer<typeof CalendarConnectionInput>;
export type CalendarProviderKind = CalendarConnectionInput['provider'];

/**
 * [BE-CAL-01] One adapter per provider kind. Adapters are stateless; the
 * connection is passed to every call.
 */
export interface CalendarProvider {
  readonly kind: CalendarProviderKind;
  /** Reads the source and returns events with row-level errors (import preview). */
  preview(conn: CalendarConnectionInput): Promise<ImportPreview>;
  /** Valid events only, for the upsert [BE-CAL-02]. */
  sync(conn: CalendarConnectionInput): Promise<NormalizedEvent[]>;
  /** Events overlapping the range. */
  listEvents(conn: CalendarConnectionInput, range: DateRange): Promise<NormalizedEvent[]>;
  /** Assignments and projects overlapping the range. */
  listTasks(conn: CalendarConnectionInput, range: DateRange): Promise<NormalizedEvent[]>;
}
