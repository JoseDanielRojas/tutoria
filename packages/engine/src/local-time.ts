// Timezone helpers (BE-X-09): instants are UTC; day-based logic uses the family timezone
// (families.timezone). Local calendar dates are plain 'yyyy-MM-dd' strings, local times 'HH:mm[:ss]'.
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

const DAY_MS = 86_400_000;

/** Local calendar date ('yyyy-MM-dd') of an instant in a timezone. */
export const localDateOf = (instant: Date | string, timeZone: string): string =>
  formatInTimeZone(new Date(instant), timeZone, 'yyyy-MM-dd');

const dateToUtcMs = (localDate: string): number => {
  const [y, m, d] = localDate.split('-').map(Number);
  return Date.UTC(y ?? NaN, (m ?? NaN) - 1, d ?? NaN);
};

/** Whole calendar days from `a` to `b` (both 'yyyy-MM-dd'); negative if b is before a. */
export const daysBetweenLocalDates = (a: string, b: string): number =>
  Math.round((dateToUtcMs(b) - dateToUtcMs(a)) / DAY_MS);

/** Add calendar days to a local date. */
export const addLocalDays = (localDate: string, days: number): string =>
  new Date(dateToUtcMs(localDate) + days * DAY_MS).toISOString().slice(0, 10);

/** Weekday of a local date, 0 = Sunday (study_availability.weekday). */
export const weekdayOfLocalDate = (localDate: string): number =>
  new Date(dateToUtcMs(localDate)).getUTCDay();

/** Minutes since local midnight for 'HH:mm' or 'HH:mm:ss' (Postgres `time`). */
export const parseTimeOfDay = (time: string): number => {
  const [h, m] = time.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

const pad = (n: number): string => String(n).padStart(2, '0');

/** UTC instant of a local date + minutes since local midnight in a timezone. */
export const zonedToUtc = (localDate: string, minuteOfDay: number, timeZone: string): Date => {
  const dayOffset = Math.floor(minuteOfDay / 1440);
  const minutes = minuteOfDay - dayOffset * 1440;
  const date = addLocalDays(localDate, dayOffset);
  return fromZonedTime(
    `${date}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00`,
    timeZone,
  );
};
