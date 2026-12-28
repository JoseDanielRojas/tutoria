// Errors thrown by the calendar adapters. Problems inside a file are not thrown:
// they are returned as ImportIssue rows for the preview. Messages never include the
// source URL (a private iCal URL is a secret) or file content.

export const CALENDAR_SOURCE_ERROR_CODES = [
  'invalid_input',
  'invalid_timezone',
  'invalid_url',
  'fetch_failed',
  'fetch_too_large',
  'fetch_timeout',
] as const;
export type CalendarSourceErrorCode = (typeof CALENDAR_SOURCE_ERROR_CODES)[number];

export class CalendarSourceError extends Error {
  readonly code: CalendarSourceErrorCode;
  /** HTTP status of the remote calendar, when the fetch got a response. */
  readonly status: number | undefined;

  constructor(code: CalendarSourceErrorCode, status?: number) {
    super(`calendar source error: ${code}${status === undefined ? '' : ` (${status})`}`);
    this.name = 'CalendarSourceError';
    this.code = code;
    this.status = status;
  }
}
