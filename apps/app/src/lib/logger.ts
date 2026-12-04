import { EVENT_NAME, safeData } from './scrub';

/** Fields a log event may carry. Only ids and technical fields survive (see `safeData`). */
export type LogData = Record<string, string | number | boolean | null | undefined>;

/** Where scrubbed events go. */
export type LogSink = (event: { name: string; data?: Record<string, unknown> }) => void;

export interface Logger {
  /** `name` is a dotted event name such as `api.error`; any other name is replaced. */
  event(name: string, data?: LogData): void;
}

/**
 * The app logger (M01-R18, FE-X-08). It never sends names, emails, birth dates, PINs, consent
 * text or anything the student typed: event names are fixed identifiers and data keeps ids and
 * technical fields only. Free text, such as an error message, has no field to go in.
 */
export function createLogger(sink: LogSink): Logger {
  return {
    event(name, data) {
      const safeName = EVENT_NAME.test(name) ? name : 'log.invalid_name';
      const kept = safeData(data);
      sink(kept ? { name: safeName, data: kept } : { name: safeName });
    },
  };
}

let appSink: LogSink = () => undefined;

/** Where the app logger sends events. `initMonitoring` points it at Sentry when a DSN is set. */
export function setLogSink(sink: LogSink): void {
  appSink = sink;
}

/** The app-wide logger. Nothing is sent until monitoring sets a sink. */
export const logger = createLogger((event) => appSink(event));
