import { describe, expect, it } from 'vitest';

import {
  addLocalDays,
  daysBetweenLocalDates,
  localDateOf,
  parseTimeOfDay,
  weekdayOfLocalDate,
  zonedToUtc,
} from './local-time.ts';

describe('BE-X-09 local time helpers', () => {
  it('BE-X-09 localDateOf uses the family timezone', () => {
    expect(localDateOf('2026-12-02T05:30:00.000Z', 'America/Costa_Rica')).toBe('2026-12-01');
    expect(localDateOf('2026-12-02T05:30:00.000Z', 'UTC')).toBe('2026-12-02');
  });

  it('BE-X-09 calendar arithmetic on local dates', () => {
    expect(addLocalDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addLocalDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(daysBetweenLocalDates('2026-12-01', '2026-12-03')).toBe(2);
    expect(daysBetweenLocalDates('2026-12-03', '2026-12-01')).toBe(-2);
    expect(weekdayOfLocalDate('2026-12-06')).toBe(0); // Sunday
    expect(weekdayOfLocalDate('2026-12-07')).toBe(1); // Monday
  });

  it('BE-X-09 parses Postgres time values', () => {
    expect(parseTimeOfDay('06:30')).toBe(390);
    expect(parseTimeOfDay('20:00:00')).toBe(1200);
  });

  it('BE-X-09 zonedToUtc handles DST and minutes past midnight', () => {
    expect(zonedToUtc('2026-12-07', 15 * 60, 'America/Costa_Rica').toISOString()).toBe(
      '2026-12-07T21:00:00.000Z',
    );
    // New York: EST in January (UTC-5), EDT in July (UTC-4)
    expect(zonedToUtc('2026-01-15', 9 * 60, 'America/New_York').toISOString()).toBe(
      '2026-01-15T14:00:00.000Z',
    );
    expect(zonedToUtc('2026-07-15', 9 * 60, 'America/New_York').toISOString()).toBe(
      '2026-07-15T13:00:00.000Z',
    );
    expect(zonedToUtc('2026-12-07', 1440 + 30, 'UTC').toISOString()).toBe(
      '2026-12-08T00:30:00.000Z',
    );
  });
});
