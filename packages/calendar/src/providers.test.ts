import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { CalendarSourceError } from './errors.ts';
import type { IcalFetcher } from './fetcher.ts';
import { createCalendarProviders, getCalendarProvider } from './providers.ts';
import type { CalendarConnectionInput } from './types.ts';
import { NormalizedEvent } from './types.ts';

const fixture = (name: string): string =>
  readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8');
const TZ = 'America/Costa_Rica';
const now = (): Date => new Date('2027-02-15T00:00:00Z');

function fakeFetcher(body: string): IcalFetcher & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    fetchText(url: URL) {
      calls.push(url.toString());
      return Promise.resolve(body);
    },
  };
}

describe('BE-CAL-01 CalendarProvider adapters', () => {
  it('BE-CAL-01 offers the four Phase 1 adapters and no Cloud Campus adapter', () => {
    const providers = createCalendarProviders({ fetcher: fakeFetcher(''), now });
    expect(Object.keys(providers).sort()).toEqual(['csv_file', 'ical_file', 'ical_url', 'manual']);
    for (const [kind, p] of Object.entries(providers)) expect(p.kind).toBe(kind);
  });

  it('BE-CAL-01 BE-CAL-03 ical_url fetches through the injected fetcher and parses', async () => {
    const fetcher = fakeFetcher(fixture('school-calendar.ics'));
    const provider = getCalendarProvider('ical_url', { fetcher, now });
    const events = await provider.sync({
      provider: 'ical_url',
      timezone: TZ,
      url: 'webcal://calendar.example.com/private-token/basic.ics',
    });
    expect(fetcher.calls).toEqual(['https://calendar.example.com/private-token/basic.ics']);
    expect(events).toHaveLength(9);
    for (const e of events) expect(NormalizedEvent.safeParse(e).success).toBe(true);
  });

  it('BE-CAL-03 ical_url rejects private hosts without fetching', async () => {
    const fetcher = fakeFetcher('');
    const provider = getCalendarProvider('ical_url', { fetcher, now });
    await expect(
      provider.sync({ provider: 'ical_url', timezone: TZ, url: 'https://10.0.0.5/cal.ics' }),
    ).rejects.toMatchObject({ code: 'invalid_url' });
    expect(fetcher.calls).toEqual([]);
  });

  it('BE-CAL-04 ical_file and csv_file previews return row-level errors', async () => {
    const providers = createCalendarProviders({ fetcher: fakeFetcher(''), now });
    const ics = await providers.ical_file.preview({
      provider: 'ical_file',
      timezone: TZ,
      content: fixture('school-calendar.ics'),
    });
    expect(ics.errors.length).toBeGreaterThan(0);
    const csv = await providers.csv_file.preview({
      provider: 'csv_file',
      timezone: TZ,
      content: fixture('errors.csv'),
    });
    expect(csv.items).toHaveLength(1);
    expect(csv.errors.every((e) => typeof e.row === 'number')).toBe(true);
  });

  it('BE-CAL-01 sync returns only valid events, all matching the NormalizedEvent schema', async () => {
    const provider = getCalendarProvider('csv_file', { fetcher: fakeFetcher(''), now });
    const events = await provider.sync({
      provider: 'csv_file',
      timezone: TZ,
      content: fixture('valid.csv'),
    });
    expect(events).toHaveLength(5);
    for (const e of events) expect(NormalizedEvent.parse(e)).toEqual(e);
  });

  it('BE-CAL-01 listEvents filters by range and listTasks returns assignments and projects', async () => {
    const provider = getCalendarProvider('ical_file', { fetcher: fakeFetcher(''), now });
    const conn: CalendarConnectionInput = {
      provider: 'ical_file',
      timezone: TZ,
      content: fixture('school-calendar.ics'),
    };
    const march = { from: new Date('2027-03-01T00:00:00Z'), to: new Date('2027-03-31T23:59:59Z') };
    const events = await provider.listEvents(conn, march);
    expect(events.map((e) => e.title)).toContain('Examen de Matemáticas');
    expect(events.map((e) => e.title)).toContain('Vacaciones de Semana Santa'); // starts 29 March
    expect(events.every((e) => e.startsAt.getTime() <= march.to.getTime())).toBe(true);
    expect(events.map((e) => e.title)).not.toContain('Festival de lectura'); // April

    const april = { from: new Date('2027-04-01T00:00:00Z'), to: new Date('2027-04-30T00:00:00Z') };
    const tasks = await provider.listTasks(conn, april);
    expect(tasks.map((t) => t.type).sort()).toEqual(['assignment', 'project']);
    // multi-day holiday that started in March still overlaps April
    expect((await provider.listEvents(conn, april)).map((e) => e.type)).toContain('holiday');
  });

  it('BE-CAL-01 manual adapter validates its events', async () => {
    const provider = getCalendarProvider('manual', { fetcher: fakeFetcher(''), now });
    const preview = await provider.preview({
      provider: 'manual',
      timezone: TZ,
      events: [{ type: 'exam', title: 'Examen', date: '2027-03-10' }, { nope: true }],
    });
    expect(preview.items).toHaveLength(1);
    expect(preview.errors).toEqual([{ row: 2, code: 'invalid_row', field: 'type' }]);
  });

  it('BE-CAL-01 rejects an invalid timezone or a connection of another kind', async () => {
    const providers = createCalendarProviders({ fetcher: fakeFetcher(''), now });
    await expect(
      providers.csv_file.sync({ provider: 'csv_file', timezone: 'Mars/Olympus', content: '' }),
    ).rejects.toMatchObject({ code: 'invalid_timezone' });
    await expect(
      providers.csv_file.sync({ provider: 'ical_file', timezone: TZ, content: '' }),
    ).rejects.toBeInstanceOf(CalendarSourceError);
  });

  it('BE-CAL-03 uses the injected clock for the recurrence window', async () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:w@x',
      'DTSTART:20200106T130000Z',
      'RRULE:FREQ=WEEKLY',
      'SUMMARY:Club',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const clock = vi.fn(now);
    const provider = getCalendarProvider('ical_file', { fetcher: fakeFetcher(''), now: clock });
    const events = await provider.sync({ provider: 'ical_file', timezone: TZ, content: ics });
    expect(clock).toHaveBeenCalled();
    expect(events[0]?.startsAt.getTime()).toBeGreaterThanOrEqual(
      new Date('2027-01-15T00:00:00Z').getTime(),
    );
  });
});
