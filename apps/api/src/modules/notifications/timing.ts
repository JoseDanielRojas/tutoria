// Quiet hours and daily caps in the family timezone [BE-NOT-03] [BE-X-09]. Pure.
import { addLocalDays, localDateOf, parseTimeOfDay, zonedToUtc } from '@tutoria/engine';
import { formatInTimeZone } from 'date-fns-tz';
import { z } from 'zod';

export interface QuietHours {
  /** 'HH:mm[:ss]' local; may wrap midnight (20:00 → 06:30). Equal start/end = no quiet hours. */
  start: string;
  end: string;
}

function minuteOfDay(now: Date, timezone: string): number {
  return parseTimeOfDay(formatInTimeZone(now, timezone, 'HH:mm'));
}

/** End of the quiet period `now` falls in, or null when `now` is outside quiet hours. */
export function quietHoursEnd(now: Date, timezone: string, quiet: QuietHours): Date | null {
  const qs = parseTimeOfDay(quiet.start);
  const qe = parseTimeOfDay(quiet.end);
  if (qs === qe) return null;
  const m = minuteOfDay(now, timezone);
  const today = localDateOf(now, timezone);
  if (qs < qe) {
    return m >= qs && m < qe ? zonedToUtc(today, qe, timezone) : null;
  }
  // Wraps midnight: [qs, 24:00) ∪ [00:00, qe)
  if (m >= qs) return zonedToUtc(addLocalDays(today, 1), qe, timezone);
  if (m < qe) return zonedToUtc(today, qe, timezone);
  return null;
}

/** UTC instant of local midnight starting the day of `now` (for "sent today" counts). */
export function startOfLocalDay(now: Date, timezone: string): Date {
  return zonedToUtc(localDateOf(now, timezone), 0, timezone);
}

const HighSeverity = z.object({ severity: z.literal('high') });

/** Safety alerts of severity `high` bypass quiet hours (BE-NOT-03, BE-SAF-02). */
export function bypassesQuietHours(type: string, data: unknown): boolean {
  return type === 'safety' && HighSeverity.safeParse(data).success;
}
