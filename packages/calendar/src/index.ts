// Calendar adapters (specs/backend.md §11) [BE-CAL-01] [BE-CAL-02] [BE-CAL-04].
// Pure library: no DB access. Network only through the injectable IcalFetcher.
export {
  EVENT_TYPES,
  EventType,
  TASK_EVENT_TYPES,
  NormalizedEvent,
  ManualEventInput,
  CalendarConnectionInput,
  IMPORT_ISSUE_CODES,
  ImportIssueCode,
  TITLE_MAX,
  DESCRIPTION_MAX,
  TOPIC_MAX,
} from './types.ts';
export type {
  CalendarProvider,
  CalendarProviderKind,
  DateRange,
  ExpansionWindow,
  ImportIssue,
  ImportPreview,
  PreviewItem,
} from './types.ts';
export { CalendarSourceError, CALENDAR_SOURCE_ERROR_CODES } from './errors.ts';
export type { CalendarSourceErrorCode } from './errors.ts';
export {
  createCalendarProviders,
  getCalendarProvider,
  expansionWindow,
  overlaps,
  EXPANSION_PAST_DAYS,
  EXPANSION_FUTURE_DAYS,
} from './providers.ts';
export type { CalendarProviderDeps } from './providers.ts';
export {
  parseCalendarCsv,
  readCsvRecords,
  CSV_TEMPLATE_COLUMNS,
  CSV_MAX_BYTES,
  CSV_MAX_ROWS,
} from './csv.ts';
export type { CsvParseOptions, CsvRecord } from './csv.ts';
export { parseIcs, ICS_MAX_BYTES, ICS_MAX_EVENTS, ICS_MAX_OCCURRENCES } from './ical.ts';
export type { IcsParseOptions } from './ical.ts';
export { normalizeManualEvents } from './manual.ts';
export { createHttpIcalFetcher, normalizeIcalUrl } from './fetcher.ts';
export type { IcalFetcher, FetchLike, HttpIcalFetcherOptions } from './fetcher.ts';
export { planSync } from './sync-plan.ts';
export type { ExistingEventRef, SyncPlan, PlanSyncOptions } from './sync-plan.ts';
export { isValidTimeZone } from './time.ts';
export { CSV_TEMPLATE_PATH } from './template.ts';
