// iCalendar (.ics) import for ical_file and ical_url connections [BE-CAL-01] [BE-CAL-02].
//
// - Times with TZID use that IANA zone; floating times and all-day dates use the
//   family timezone; `Z` times are UTC. Unknown TZIDs (e.g. Windows names) fall back
//   to the family timezone with an `unknown_timezone` warning.
// - sourceRef = UID, or `UID#<recurrence instant>` for each occurrence of a recurring
//   event (RRULE/RDATE/EXDATE and RECURRENCE-ID overrides via ical.js). Events
//   without UID get a content hash.
// - Recurring events are expanded inside the given window only.
// - STATUS:CANCELLED events are left out; the sync marks them cancelled because
//   they are no longer in the source (planSync).
import ICAL from 'ical.js';
import { hashSourceRef } from './source-ref.ts';
import { isValidTimeZone, startOfDayUtc, wallTimeToUtc } from './time.ts';
import type { ExpansionWindow, ImportIssue, ImportPreview, NormalizedEvent } from './types.ts';
import { DESCRIPTION_MAX, TITLE_MAX } from './types.ts';
import { eventTypeFromText, stripBom, subjectCodeFromText } from './vocabulary.ts';

export const ICS_MAX_BYTES = 5_000_000;
export const ICS_MAX_EVENTS = 5_000;
/** Occurrences expanded per recurring event at most. */
export const ICS_MAX_OCCURRENCES = 500;
/** Hard cap on recurrence iterations, including occurrences before the window. */
export const ICS_MAX_RECURRENCE_ITERATIONS = 20_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const PAST_OCCURRENCE_MARGIN_MS = 31 * DAY_MS;

type IcalComponent = InstanceType<typeof ICAL.Component>;
type IcalTime = InstanceType<typeof ICAL.Time>;
interface OccurrenceDetails {
  item: { component: IcalComponent };
  startDate: IcalTime;
  endDate: IcalTime;
}

export interface IcsParseOptions {
  timezone: string;
  window: ExpansionWindow;
  maxBytes?: number;
  maxEvents?: number;
}

interface Ctx {
  timezone: string;
  warnings: ImportIssue[];
  row: number;
}

function text(comp: IcalComponent, name: string): string {
  const v: unknown = comp.getFirstPropertyValue(name);
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
}

function multilineText(comp: IcalComponent, name: string): string {
  const v: unknown = comp.getFirstPropertyValue(name);
  return typeof v === 'string' ? v.trim() : '';
}

function categories(comp: IcalComponent): string {
  return comp
    .getAllProperties('categories')
    .flatMap((p) => p.getValues() as unknown[])
    .filter((v): v is string => typeof v === 'string')
    .join(' ');
}

function tzidOf(comp: IcalComponent, propName: string): string | undefined {
  const prop = comp.getFirstProperty(propName);
  if (!prop) return undefined;
  const tz: unknown = prop.getParameter('tzid');
  return typeof tz === 'string' && tz !== '' ? tz : undefined;
}

function toUtc(time: IcalTime, tzid: string | undefined, ctx: Ctx): Date {
  const parts = { year: time.year, month: time.month, day: time.day };
  if (time.isDate) return startOfDayUtc(parts, ctx.timezone);
  const wall = { ...parts, hour: time.hour, minute: time.minute, second: time.second };
  if (time.zone?.tzid === 'UTC') {
    return new Date(
      Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second),
    );
  }
  let zone = ctx.timezone;
  if (tzid !== undefined) {
    if (isValidTimeZone(tzid)) zone = tzid;
    else if (!ctx.warnings.some((w) => w.row === ctx.row && w.code === 'unknown_timezone')) {
      ctx.warnings.push({ row: ctx.row, code: 'unknown_timezone' });
    }
  }
  return wallTimeToUtc(wall, zone);
}

function clip(value: string, max: number, ctx: Ctx, field: string): string {
  if (value.length <= max) return value;
  ctx.warnings.push({ row: ctx.row, code: 'text_truncated', field });
  return value.slice(0, max);
}

interface Occurrence {
  comp: IcalComponent; // master or the RECURRENCE-ID override
  start: IcalTime;
  end: IcalTime | null;
}

function buildEvent(
  occ: Occurrence,
  sourceRef: string,
  ctx: Ctx,
  errors: ImportIssue[],
): NormalizedEvent | null {
  const summary = text(occ.comp, 'summary');
  if (summary === '') {
    errors.push({ row: ctx.row, code: 'missing_title', field: 'SUMMARY' });
    return null;
  }
  const title = clip(summary, TITLE_MAX, ctx, 'SUMMARY');
  const descriptionRaw = multilineText(occ.comp, 'description');
  const cats = categories(occ.comp);
  const startsAt = toUtc(occ.start, tzidOf(occ.comp, 'dtstart'), ctx);
  const endsAt = occ.end
    ? toUtc(occ.end, tzidOf(occ.comp, 'dtend') ?? tzidOf(occ.comp, 'dtstart'), ctx)
    : undefined;
  const type = eventTypeFromText(cats) ?? eventTypeFromText(summary) ?? 'activity';
  const subjectCode = subjectCodeFromText(`${cats} ${summary}`);
  return {
    sourceRef,
    type,
    title,
    startsAt,
    allDay: occ.start.isDate,
    ...(endsAt && endsAt.getTime() > startsAt.getTime() ? { endsAt } : {}),
    ...(descriptionRaw !== ''
      ? { description: clip(descriptionRaw, DESCRIPTION_MAX, ctx, 'DESCRIPTION') }
      : {}),
    ...(subjectCode ? { subjectCode } : {}),
  };
}

function hasEnd(comp: IcalComponent): boolean {
  return comp.hasProperty('dtend') || comp.hasProperty('duration');
}

/** Parses .ics text into events plus per-VEVENT errors and warnings. */
export function parseIcs(content: string, options: IcsParseOptions): ImportPreview {
  const errors: ImportIssue[] = [];
  const warnings: ImportIssue[] = [];
  const items: ImportPreview['items'] = [];

  if (Buffer.byteLength(content, 'utf8') > (options.maxBytes ?? ICS_MAX_BYTES)) {
    return { items, errors: [{ row: null, code: 'file_too_large' }], warnings };
  }
  if (content.trim() === '')
    return { items, errors: [{ row: null, code: 'empty_file' }], warnings };

  let root: IcalComponent;
  try {
    const jcal: unknown = ICAL.parse(stripBom(content));
    if (!Array.isArray(jcal)) throw new Error('not jCal');
    root = new ICAL.Component(jcal);
    if (root.name !== 'vcalendar') throw new Error('not a VCALENDAR');
  } catch {
    return { items, errors: [{ row: null, code: 'invalid_ics' }], warnings };
  }

  const vevents = root.getAllSubcomponents('vevent');
  if (vevents.length === 0) return { items, errors: [{ row: null, code: 'no_events' }], warnings };
  if (vevents.length > (options.maxEvents ?? ICS_MAX_EVENTS)) {
    return { items, errors: [{ row: null, code: 'too_many_rows' }], warnings };
  }

  // Overrides (RECURRENCE-ID) are attached to their master by UID.
  const masterUids = new Set(
    vevents.filter((v) => !v.hasProperty('recurrence-id')).map((v) => text(v, 'uid')),
  );
  const overridesByUid = new Map<string, IcalComponent[]>();
  for (const v of vevents) {
    const uid = text(v, 'uid');
    if (v.hasProperty('recurrence-id') && uid !== '' && masterUids.has(uid)) {
      overridesByUid.set(uid, [...(overridesByUid.get(uid) ?? []), v]);
    }
  }

  const seen = new Set<string>();
  const push = (row: number, event: NormalizedEvent | null): void => {
    if (!event) return;
    if (seen.has(event.sourceRef)) {
      warnings.push({ row, code: 'duplicate' });
      return;
    }
    seen.add(event.sourceRef);
    items.push({ row, event });
  };

  vevents.forEach((vevent, i) => {
    const row = i + 1;
    const ctx: Ctx = { timezone: options.timezone, warnings, row };
    const uid = text(vevent, 'uid');
    const isOverride = vevent.hasProperty('recurrence-id');
    if (isOverride && uid !== '' && masterUids.has(uid)) return; // expanded with its master
    if (!vevent.hasProperty('dtstart')) {
      errors.push({ row, code: 'missing_date', field: 'DTSTART' });
      return;
    }

    let event: InstanceType<typeof ICAL.Event>;
    try {
      event = new ICAL.Event(vevent);
      for (const o of overridesByUid.get(uid) ?? []) event.relateException(o);
    } catch {
      errors.push({ row, code: 'invalid_date', field: 'DTSTART' });
      return;
    }

    if (uid === '') warnings.push({ row, code: 'missing_uid' });
    const baseRef =
      uid !== ''
        ? uid
        : hashSourceRef('ics', [event.startDate.toString(), text(vevent, 'summary')]);

    if (!event.isRecurring()) {
      if (text(vevent, 'status').toUpperCase() === 'CANCELLED') return;
      const ref = isOverride
        ? `${baseRef}#${toUtc(event.recurrenceId, tzidOf(vevent, 'recurrence-id'), ctx).toISOString()}`
        : baseRef;
      push(
        row,
        buildEvent(
          { comp: vevent, start: event.startDate, end: hasEnd(vevent) ? event.endDate : null },
          ref,
          ctx,
          errors,
        ),
      );
      return;
    }

    const masterTz = tzidOf(vevent, 'dtstart');
    const iterator = event.iterator();
    // Only occurrences inside the window count toward ICS_MAX_OCCURRENCES, so a daily event
    // that started years ago still shows its current dates. Iterations have their own cap.
    let count = 0;
    let iterations = 0;
    // Occurrences that end well before the window are skipped without the (slow) occurrence
    // details. The margin covers an exception that lengthens or moves one occurrence.
    const skipBeforeMs =
      options.window.from.getTime() -
      Math.max(0, event.duration.toSeconds()) * 1000 -
      PAST_OCCURRENCE_MARGIN_MS;
    for (let next = iterator.next(); next; next = iterator.next()) {
      if (++iterations > ICS_MAX_RECURRENCE_ITERATIONS) {
        warnings.push({ row, code: 'recurrence_truncated' });
        break;
      }
      // Wall time read as UTC is within a day of the real instant: enough to skip the
      // time zone conversion for old occurrences.
      const wallAsUtc = Date.UTC(next.year, next.month - 1, next.day, next.hour, next.minute);
      if (wallAsUtc < skipBeforeMs - DAY_MS) continue;
      const occStartUtc = toUtc(next, masterTz, ctx);
      if (occStartUtc.getTime() > options.window.to.getTime()) break;
      if (occStartUtc.getTime() < skipBeforeMs) continue;
      // ical.js types reference an unresolved typedef; narrow to what we use.
      const details = event.getOccurrenceDetails(next) as unknown as OccurrenceDetails;
      const comp = details.item.component;
      if (text(comp, 'status').toUpperCase() === 'CANCELLED') continue;
      const occ: Occurrence = {
        comp,
        start: details.startDate,
        end: hasEnd(comp) || hasEnd(vevent) ? details.endDate : null,
      };
      const lastInstant = toUtc(occ.end ?? occ.start, masterTz, ctx);
      if (lastInstant.getTime() < options.window.from.getTime()) continue;
      if (++count > ICS_MAX_OCCURRENCES) {
        warnings.push({ row, code: 'recurrence_truncated' });
        break;
      }
      push(row, buildEvent(occ, `${baseRef}#${occStartUtc.toISOString()}`, ctx, errors));
    }
  });

  return { items, errors, warnings };
}
