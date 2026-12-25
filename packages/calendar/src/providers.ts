// [BE-CAL-01] CalendarProvider adapters for Phase 1: manual, ical_url, ical_file,
// csv_file. No Cloud Campus adapter until Phase 0 confirms access; no credential
// scraping.
import { parseCalendarCsv } from './csv.ts';
import { CalendarSourceError } from './errors.ts';
import type { IcalFetcher } from './fetcher.ts';
import { createHttpIcalFetcher, normalizeIcalUrl } from './fetcher.ts';
import { parseIcs } from './ical.ts';
import { normalizeManualEvents } from './manual.ts';
import { isValidTimeZone } from './time.ts';
import type {
  CalendarProvider,
  CalendarProviderKind,
  DateRange,
  ExpansionWindow,
  ImportPreview,
  NormalizedEvent,
} from './types.ts';
import { CalendarConnectionInput, TASK_EVENT_TYPES } from './types.ts';

export const EXPANSION_PAST_DAYS = 31;
export const EXPANSION_FUTURE_DAYS = 400;
const DAY_MS = 86_400_000;

export interface CalendarProviderDeps {
  /** Fetcher for ical_url; defaults to the https fetcher. Inject a fake in tests. */
  fetcher?: IcalFetcher;
  /** Clock for the recurrence expansion window. */
  now?: () => Date;
}

/** Recurring events are expanded from 31 days ago to 400 days ahead (a school year). */
export function expansionWindow(now: Date): ExpansionWindow {
  return {
    from: new Date(now.getTime() - EXPANSION_PAST_DAYS * DAY_MS),
    to: new Date(now.getTime() + EXPANSION_FUTURE_DAYS * DAY_MS),
  };
}

export function overlaps(event: NormalizedEvent, range: DateRange): boolean {
  const end = event.endsAt ?? event.startsAt;
  return event.startsAt.getTime() <= range.to.getTime() && end.getTime() >= range.from.getTime();
}

type Reader = (conn: CalendarConnectionInput, window: ExpansionWindow) => Promise<ImportPreview>;

function makeProvider(kind: CalendarProviderKind, read: Reader, now: () => Date): CalendarProvider {
  const preview = async (raw: CalendarConnectionInput): Promise<ImportPreview> => {
    const parsed = CalendarConnectionInput.safeParse(raw);
    if (!parsed.success || parsed.data.provider !== kind) {
      throw new CalendarSourceError('invalid_input');
    }
    if (!isValidTimeZone(parsed.data.timezone)) throw new CalendarSourceError('invalid_timezone');
    return read(parsed.data, expansionWindow(now()));
  };
  const sync = async (conn: CalendarConnectionInput): Promise<NormalizedEvent[]> =>
    (await preview(conn)).items.map((i) => i.event);
  return {
    kind,
    preview,
    sync,
    async listEvents(conn, range) {
      return (await sync(conn)).filter((e) => overlaps(e, range));
    },
    async listTasks(conn, range) {
      return (await sync(conn)).filter(
        (e) => TASK_EVENT_TYPES.includes(e.type) && overlaps(e, range),
      );
    },
  };
}

export function createCalendarProviders(
  deps: CalendarProviderDeps = {},
): Record<CalendarProviderKind, CalendarProvider> {
  const now = deps.now ?? (() => new Date());
  const fetcher = deps.fetcher ?? createHttpIcalFetcher();
  return {
    manual: makeProvider(
      'manual',
      (conn) =>
        Promise.resolve(
          conn.provider === 'manual'
            ? normalizeManualEvents(conn.events, conn.timezone)
            : { items: [], errors: [], warnings: [] },
        ),
      now,
    ),
    ical_file: makeProvider(
      'ical_file',
      (conn, window) =>
        Promise.resolve(
          conn.provider === 'ical_file'
            ? parseIcs(conn.content, { timezone: conn.timezone, window })
            : { items: [], errors: [], warnings: [] },
        ),
      now,
    ),
    ical_url: makeProvider(
      'ical_url',
      async (conn, window) => {
        if (conn.provider !== 'ical_url') return { items: [], errors: [], warnings: [] };
        const text = await fetcher.fetchText(normalizeIcalUrl(conn.url));
        return parseIcs(text, { timezone: conn.timezone, window });
      },
      now,
    ),
    csv_file: makeProvider(
      'csv_file',
      (conn) =>
        Promise.resolve(
          conn.provider === 'csv_file'
            ? parseCalendarCsv(conn.content, { timezone: conn.timezone })
            : { items: [], errors: [], warnings: [] },
        ),
      now,
    ),
  };
}

export function getCalendarProvider(
  kind: CalendarProviderKind,
  deps: CalendarProviderDeps = {},
): CalendarProvider {
  return createCalendarProviders(deps)[kind];
}
