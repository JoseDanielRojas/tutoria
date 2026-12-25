import { describe, expect, it } from 'vitest';
import { isValidTimeZone, parseDateCell, parseTimeCell, wallTimeToUtc } from './time.ts';
import {
  eventTypeFromCell,
  eventTypeFromText,
  subjectCodeFromCell,
  subjectCodeFromText,
} from './vocabulary.ts';

describe('BE-CAL-04 date and time cells', () => {
  it.each([
    ['2027-03-10', { year: 2027, month: 3, day: 10 }],
    ['10/03/2027', { year: 2027, month: 3, day: 10 }],
    ['1/3/2027', { year: 2027, month: 3, day: 1 }],
    ['10-03-2027', { year: 2027, month: 3, day: 10 }],
    ['29/02/2028', { year: 2028, month: 2, day: 29 }],
  ])('BE-CAL-04 parses date %s', (raw, expected) => {
    expect(parseDateCell(raw)).toEqual(expected);
  });

  it.each(['29/02/2027', '03/15/2027', '2027/03/10', '10 marzo', '', '00/01/2027'])(
    'BE-CAL-04 rejects date %s',
    (raw) => {
      expect(parseDateCell(raw)).toBeNull();
    },
  );

  it.each([
    ['07:30', { hour: 7, minute: 30 }],
    ['7:30', { hour: 7, minute: 30 }],
    ['14:00:00', { hour: 14, minute: 0 }],
    ['2:00 p. m.', { hour: 14, minute: 0 }],
    ['12:15 am', { hour: 0, minute: 15 }],
    ['12:15 PM', { hour: 12, minute: 15 }],
  ])('BE-CAL-04 parses time %s', (raw, expected) => {
    expect(parseTimeCell(raw)).toEqual(expected);
  });

  it.each(['24:00', '7:60', '13:00 pm', 'mediodía'])('BE-CAL-04 rejects time %s', (raw) => {
    expect(parseTimeCell(raw)).toBeNull();
  });
});

describe('BE-CAL-02 timezone conversion', () => {
  it('BE-CAL-02 converts wall-clock time with the family timezone, DST included', () => {
    const t = { year: 2027, month: 3, day: 10, hour: 7, minute: 30, second: 0 };
    expect(wallTimeToUtc(t, 'America/Costa_Rica').toISOString()).toBe('2027-03-10T13:30:00.000Z');
    expect(wallTimeToUtc({ ...t, month: 1 }, 'America/New_York').toISOString()).toBe(
      '2027-01-10T12:30:00.000Z',
    );
    expect(wallTimeToUtc({ ...t, month: 7 }, 'America/New_York').toISOString()).toBe(
      '2027-07-10T11:30:00.000Z',
    );
  });

  it('BE-CAL-02 validates IANA timezones', () => {
    expect(isValidTimeZone('America/Costa_Rica')).toBe(true);
    expect(isValidTimeZone('Central America Standard Time')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });
});

describe('BE-CAL-04 Spanish vocabulary', () => {
  it('BE-CAL-04 maps tipo and materia cells without accents or case', () => {
    expect(eventTypeFromCell('Reunión')).toBe('meeting');
    expect(eventTypeFromCell('EXAMEN')).toBe('exam');
    expect(eventTypeFromCell('cumpleaños')).toBeNull();
    expect(subjectCodeFromCell('Estudios Sociales')).toBe('social_studies');
    expect(subjectCodeFromCell('español')).toBe('spanish');
    expect(subjectCodeFromCell('Música')).toBeNull();
  });

  it('BE-CAL-03 detects only unambiguous subjects and types inside titles', () => {
    expect(subjectCodeFromText('Examen de Matemáticas')).toBe('math');
    expect(subjectCodeFromText('Tomamos mate en el recreo')).toBeNull();
    expect(eventTypeFromText('Entrega de proyecto')).toBe('project');
    expect(eventTypeFromText('Festival de lectura')).toBeNull();
    expect(eventTypeFromText('Lectura libre')).toBeNull();
    expect(eventTypeFromText('Tema libre: exposición')).toBeNull();
    expect(eventTypeFromText('Día libre por el Día del Maestro')).toBe('holiday');
  });
});
