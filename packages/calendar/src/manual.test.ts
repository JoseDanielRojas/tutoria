import { describe, expect, it } from 'vitest';
import { normalizeManualEvents } from './manual.ts';

const TZ = 'America/Costa_Rica';

describe('BE-CAL-01 manual adapter', () => {
  it('BE-CAL-01 normalizes timed and all-day manual events to UTC', () => {
    const { items, errors } = normalizeManualEvents(
      [
        {
          clientRef: 'e1',
          type: 'exam',
          subjectCode: 'math',
          title: 'Examen de fracciones',
          date: '2027-03-10',
          time: '07:30',
          endTime: '09:00',
          topics: ['Fracciones'],
          studentNames: ['Sofía'],
        },
        { type: 'holiday', title: 'Semana Santa', date: '2027-03-29', endDate: '2027-04-02' },
      ],
      TZ,
    );
    expect(errors).toEqual([]);
    expect(items[0]?.event).toMatchObject({
      sourceRef: 'manual:e1',
      allDay: false,
      topics: ['Fracciones'],
      studentNames: ['Sofía'],
    });
    expect(items[0]?.event.startsAt.toISOString()).toBe('2027-03-10T13:30:00.000Z');
    expect(items[0]?.event.endsAt?.toISOString()).toBe('2027-03-10T15:00:00.000Z');
    expect(items[1]?.event.allDay).toBe(true);
    expect(items[1]?.event.sourceRef).toMatch(/^manual:[0-9a-f]{32}$/);
    expect(items[1]?.event.startsAt.toISOString()).toBe('2027-03-29T06:00:00.000Z');
    expect(items[1]?.event.endsAt?.toISOString()).toBe('2027-04-03T06:00:00.000Z');
  });

  it('BE-CAL-01 validates input with Zod and reports the failing row', () => {
    const { items, errors, warnings } = normalizeManualEvents(
      [
        { type: 'birthday', title: 'x', date: '2027-03-10' },
        { type: 'exam', title: '', date: '2027-03-10' },
        { type: 'exam', title: 'x', date: '2027-02-30' },
        { type: 'exam', title: 'x', date: '2027-03-10', time: '24:00' },
        { type: 'exam', title: 'x', date: '2027-03-10', endTime: '10:00' },
        { type: 'exam', title: 'x', date: '2027-03-10', time: '10:00', endTime: '09:00' },
        { type: 'exam', title: 'ok', date: '2027-03-10' },
        { type: 'exam', title: 'ok', date: '2027-03-10' },
      ],
      TZ,
    );
    expect(errors).toEqual([
      { row: 1, code: 'invalid_row', field: 'type' },
      { row: 2, code: 'invalid_row', field: 'title' },
      { row: 3, code: 'invalid_date', field: 'date' },
      { row: 4, code: 'invalid_time', field: 'time' },
      { row: 5, code: 'invalid_time', field: 'endTime' },
      { row: 6, code: 'invalid_date', field: 'endDate' },
    ]);
    expect(warnings).toEqual([{ row: 8, code: 'duplicate' }]);
    expect(items.map((i) => i.row)).toEqual([7]);
  });
});
