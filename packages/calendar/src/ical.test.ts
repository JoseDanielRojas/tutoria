import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseIcs } from './ical.ts';
import { expansionWindow } from './providers.ts';

const fixture = (name: string): string =>
  readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8');
const TZ = 'America/Costa_Rica'; // UTC-6, no DST
const window = expansionWindow(new Date('2027-02-15T00:00:00Z'));

const wrap = (body: string): string =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//test//ES', body, 'END:VCALENDAR'].join('\r\n');

describe('BE-CAL-01 BE-CAL-02 parseIcs', () => {
  const preview = parseIcs(fixture('school-calendar.ics'), { timezone: TZ, window });
  const byRef = (ref: string) => preview.items.find((i) => i.event.sourceRef === ref)?.event;

  it('BE-CAL-02 normalizes a TZID event to UTC and keeps the UID as sourceRef', () => {
    const exam = byRef('exam-math-1@escuela.example');
    expect(exam).toMatchObject({
      type: 'exam',
      subjectCode: 'math',
      title: 'Examen de Matemáticas',
      allDay: false,
      description: 'Fracciones y decimales.\nTraer calculadora.',
    });
    expect(exam?.startsAt.toISOString()).toBe('2027-03-10T13:30:00.000Z');
    expect(exam?.endsAt?.toISOString()).toBe('2027-03-10T15:00:00.000Z');
  });

  it('BE-CAL-02 maps all-day dates to midnight in the family timezone (exclusive end)', () => {
    const holiday = byRef('holiday-week@escuela.example');
    expect(holiday).toMatchObject({ type: 'holiday', allDay: true });
    expect(holiday?.startsAt.toISOString()).toBe('2027-03-29T06:00:00.000Z');
    expect(holiday?.endsAt?.toISOString()).toBe('2027-04-03T06:00:00.000Z');
  });

  it('BE-CAL-02 keeps UTC times and reads the type from CATEGORIES', () => {
    const meeting = byRef('utc-meeting@escuela.example');
    expect(meeting?.type).toBe('meeting');
    expect(meeting?.startsAt.toISOString()).toBe('2027-03-15T23:00:00.000Z');
  });

  it('BE-CAL-02 reads floating times in the family timezone', () => {
    expect(byRef('floating@escuela.example')?.startsAt.toISOString()).toBe(
      '2027-04-07T19:00:00.000Z',
    );
  });

  it('BE-CAL-02 expands recurrences with EXDATE and RECURRENCE-ID overrides, one sourceRef per occurrence', () => {
    const quiz = preview.items
      .filter((i) => i.event.sourceRef.startsWith('weekly-quiz@escuela.example#'))
      .map((i) => i.event);
    expect(quiz.map((e) => e.sourceRef)).toEqual([
      'weekly-quiz@escuela.example#2027-03-01T16:00:00.000Z',
      'weekly-quiz@escuela.example#2027-03-15T16:00:00.000Z',
      'weekly-quiz@escuela.example#2027-03-22T16:00:00.000Z',
    ]);
    const moved = quiz[1];
    expect(moved?.title).toBe('Quiz de Ciencias (cambio de día)');
    expect(moved?.startsAt.toISOString()).toBe('2027-03-16T14:00:00.000Z');
    expect(moved?.endsAt?.toISOString()).toBe('2027-03-16T14:40:00.000Z');
    expect(quiz[0]).toMatchObject({ type: 'exam', subjectCode: 'science' });
  });

  it('BE-CAL-02 leaves cancelled events out so the sync marks them cancelled', () => {
    expect(preview.items.some((i) => i.event.sourceRef.startsWith('cancelled@'))).toBe(false);
  });

  it('BE-CAL-02 hashes events without UID and warns', () => {
    const project = preview.items.find((i) => i.row === 7)?.event;
    expect(project?.sourceRef).toMatch(/^ics:[0-9a-f]{32}$/);
    expect(project).toMatchObject({ type: 'project', subjectCode: 'social_studies', allDay: true });
    expect(preview.warnings).toContainEqual({ row: 7, code: 'missing_uid' });
  });

  it('BE-CAL-02 falls back to the family timezone for unknown TZIDs', () => {
    const task = byRef('windows-tz@escuela.example');
    expect(task).toMatchObject({ type: 'assignment', subjectCode: 'english' });
    expect(task?.startsAt.toISOString()).toBe('2027-04-05T14:00:00.000Z');
    expect(preview.warnings).toContainEqual({ row: 8, code: 'unknown_timezone' });
  });

  it('BE-CAL-04 returns row-level errors and duplicate warnings for the preview', () => {
    expect(preview.errors).toEqual([
      { row: 9, code: 'missing_title', field: 'SUMMARY' },
      { row: 10, code: 'missing_date', field: 'DTSTART' },
    ]);
    expect(preview.warnings).toContainEqual({ row: 11, code: 'duplicate' });
    expect(preview.items).toHaveLength(9);
  });

  it('BE-CAL-02 gives the same sourceRefs on every sync', () => {
    const again = parseIcs(fixture('school-calendar.ics'), { timezone: TZ, window });
    expect(again.items.map((i) => i.event.sourceRef)).toEqual(
      preview.items.map((i) => i.event.sourceRef),
    );
  });

  it('BE-CAL-02 expands open-ended recurrences only inside the window', () => {
    const ics = wrap(
      [
        'BEGIN:VEVENT',
        'UID:weekly@x',
        'DTSTART;TZID=America/Costa_Rica:20200106T070000',
        'RRULE:FREQ=WEEKLY',
        'SUMMARY:Club de lectura',
        'END:VEVENT',
      ].join('\r\n'),
    );
    const { items } = parseIcs(ics, { timezone: TZ, window });
    expect(items.length).toBeGreaterThan(50);
    for (const { event } of items) {
      expect(event.startsAt.getTime()).toBeGreaterThanOrEqual(window.from.getTime());
      expect(event.startsAt.getTime()).toBeLessThanOrEqual(window.to.getTime());
    }
  });

  it('BE-CAL-02 an old daily event still shows its dates inside the window', () => {
    // Started ~6 years before the window: more than 500 past occurrences.
    const ics = wrap(
      [
        'BEGIN:VEVENT',
        'UID:daily@x',
        'DTSTART;TZID=America/Costa_Rica:20210104T070000',
        'RRULE:FREQ=DAILY',
        'SUMMARY:Lectura diaria',
        'END:VEVENT',
      ].join('\r\n'),
    );
    const { items, warnings } = parseIcs(ics, { timezone: TZ, window });
    expect(warnings).toEqual([]);
    expect(items.length).toBeGreaterThan(100);
    expect(items[0]?.event.startsAt.getTime()).toBeGreaterThanOrEqual(window.from.getTime());
  });

  it('BE-CAL-02 caps runaway recurrences and warns', () => {
    const ics = wrap(
      [
        'BEGIN:VEVENT',
        'UID:hourly@x',
        'DTSTART:20270215T000000Z',
        'RRULE:FREQ=HOURLY',
        'SUMMARY:Spam',
        'END:VEVENT',
      ].join('\r\n'),
    );
    const preview2 = parseIcs(ics, { timezone: TZ, window });
    expect(preview2.items).toHaveLength(500);
    expect(preview2.warnings).toEqual([{ row: 1, code: 'recurrence_truncated' }]);
  });

  it('BE-CAL-04 reports invalid, empty and event-less files', () => {
    expect(parseIcs('not a calendar', { timezone: TZ, window }).errors).toEqual([
      { row: null, code: 'invalid_ics' },
    ]);
    expect(parseIcs('  ', { timezone: TZ, window }).errors).toEqual([
      { row: null, code: 'empty_file' },
    ]);
    expect(parseIcs(wrap(''), { timezone: TZ, window }).errors).toEqual([
      { row: null, code: 'no_events' },
    ]);
    expect(
      parseIcs(fixture('school-calendar.ics'), { timezone: TZ, window, maxBytes: 100 }).errors,
    ).toEqual([{ row: null, code: 'file_too_large' }]);
    expect(
      parseIcs(fixture('school-calendar.ics'), { timezone: TZ, window, maxEvents: 3 }).errors,
    ).toEqual([{ row: null, code: 'too_many_rows' }]);
  });

  it('BE-CAL-02 truncates long feed titles with a warning', () => {
    const ics = wrap(
      [
        'BEGIN:VEVENT',
        'UID:long@x',
        'DTSTART;VALUE=DATE:20270301',
        `SUMMARY:${'a'.repeat(250)}`,
        'END:VEVENT',
      ].join('\r\n'),
    );
    const res = parseIcs(ics, { timezone: TZ, window });
    expect(res.items[0]?.event.title).toHaveLength(200);
    expect(res.warnings).toEqual([{ row: 1, code: 'text_truncated', field: 'SUMMARY' }]);
  });
});
