// Wall-clock parsing and conversion to UTC with the family timezone (date-fns-tz).
import { fromZonedTime } from 'date-fns-tz';

export interface CalendarDate {
  year: number;
  month: number; // 1-12
  day: number;
}

export interface WallTime extends CalendarDate {
  hour: number;
  minute: number;
  second: number;
}

export function isValidTimeZone(tz: string): boolean {
  if (tz.trim() === '') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function pad(n: number, width = 2): string {
  return String(n).padStart(width, '0');
}

function isRealDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= daysInMonth;
}

/** Converts a wall-clock time in `timeZone` to the UTC instant. */
export function wallTimeToUtc(t: WallTime, timeZone: string): Date {
  const local = `${pad(t.year, 4)}-${pad(t.month)}-${pad(t.day)}T${pad(t.hour)}:${pad(t.minute)}:${pad(t.second)}`;
  return fromZonedTime(local, timeZone);
}

/** Local midnight of a calendar date in `timeZone`, as UTC (all-day events). */
export function startOfDayUtc(d: CalendarDate, timeZone: string): Date {
  return wallTimeToUtc({ ...d, hour: 0, minute: 0, second: 0 }, timeZone);
}

export function addDays(d: CalendarDate, days: number): CalendarDate {
  const t = new Date(Date.UTC(d.year, d.month - 1, d.day + days));
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() };
}

/**
 * Parses a template date: `YYYY-MM-DD` (ISO) or `DD/MM/YYYY` (Costa Rica / Excel es-CR;
 * `-` or `.` also accepted as separators). Month-first dates are not accepted.
 */
export function parseDateCell(raw: string): CalendarDate | null {
  const s = raw.trim();
  let year: number;
  let month: number;
  let day: number;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else if (dmy) {
    day = Number(dmy[1]);
    month = Number(dmy[2]);
    year = Number(dmy[3]);
  } else {
    return null;
  }
  return isRealDate(year, month, day) ? { year, month, day } : null;
}

/**
 * Parses a template time: 24 h `HH:MM[:SS]`, or 12 h with `am`/`pm`
 * (`a. m.`, `p.m.` spellings included).
 */
export function parseTimeCell(raw: string): { hour: number; minute: number } | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?)?$/.exec(s);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2]);
  const meridiem = m[4];
  if (minute > 59) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    const pm = meridiem.startsWith('p');
    if (hour === 12) hour = pm ? 12 : 0;
    else if (pm) hour += 12;
  } else if (hour > 23) {
    return null;
  }
  return { hour, minute };
}
