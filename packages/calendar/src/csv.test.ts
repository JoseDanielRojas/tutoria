import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CSV_TEMPLATE_COLUMNS, parseCalendarCsv, readCsvRecords } from './csv.ts';
import { CSV_TEMPLATE_PATH } from './template.ts';
import { stripBom } from './vocabulary.ts';

const fixture = (name: string): string =>
  readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8');
const TZ = 'America/Costa_Rica'; // UTC-6, no DST

describe('BE-CAL-04 CSV template reader', () => {
  it('BE-CAL-04 reads quoted fields, doubled quotes and newlines inside quotes', () => {
    const records = readCsvRecords('a,"b ""c"", d",e\n"x\ny",z\n');
    expect(records).toEqual([
      { line: 1, cells: ['a', 'b "c", d', 'e'] },
      { line: 2, cells: ['x\ny', 'z'] },
    ]);
  });

  it('BE-CAL-04 detects the ";" delimiter used by Excel in Spanish', () => {
    expect(readCsvRecords('a;b;"c;d"\r\n1;2;3')).toEqual([
      { line: 1, cells: ['a', 'b', 'c;d'] },
      { line: 2, cells: ['1', '2', '3'] },
    ]);
  });
});

describe('BE-CAL-04 parseCalendarCsv', () => {
  it('BE-CAL-04 normalizes valid rows to UTC with the family timezone', () => {
    const preview = parseCalendarCsv(fixture('valid.csv'), { timezone: TZ });
    expect(preview.errors).toEqual([]);
    expect(preview.items.map((i) => i.row)).toEqual([2, 3, 4, 6, 7]);

    const [exam, task, holiday, meeting, concert] = preview.items.map((i) => i.event);
    expect(exam).toMatchObject({
      type: 'exam',
      subjectCode: 'math',
      title: 'Primer examen parcial',
      allDay: false,
      topics: ['Fracciones', 'Decimales'],
      studentNames: ['Sofía', 'Mateo'],
    });
    expect(exam?.startsAt.toISOString()).toBe('2027-03-10T13:30:00.000Z');
    expect(exam?.sourceRef).toMatch(/^csv:[0-9a-f]{32}$/);

    expect(task).toMatchObject({ type: 'assignment', subjectCode: 'science', allDay: true });
    expect(task?.title).toBe('Maqueta "sistema solar", grupo 2');
    expect(task?.startsAt.toISOString()).toBe('2027-03-12T06:00:00.000Z');
    expect(task?.topics).toBeUndefined();
    expect(task?.studentNames).toBeUndefined();

    expect(holiday).toMatchObject({ type: 'holiday', allDay: true });
    expect(holiday?.subjectCode).toBeUndefined();

    expect(meeting?.type).toBe('meeting');
    expect(meeting?.startsAt.toISOString()).toBe('2027-03-25T20:00:00.000Z');

    expect(concert?.type).toBe('activity');
    expect(concert?.subjectCode).toBeUndefined();
  });

  it('BE-CAL-04 BE-CAL-02 warns about unknown subjects and drops duplicate rows by hash', () => {
    const preview = parseCalendarCsv(fixture('valid.csv'), { timezone: TZ });
    expect(preview.warnings).toEqual([
      { row: 7, code: 'subject_not_recognized', field: 'materia' },
      { row: 8, code: 'duplicate' },
    ]);
  });

  it('BE-CAL-02 keeps the same exam for two siblings as two events', () => {
    const csv = [
      'fecha,hora,tipo,materia,titulo,temas,estudiantes',
      '10/03/2027,07:30,examen,Ciencias,Primer parcial,La celula,Sofia',
      '10/03/2027,07:30,examen,Ciencias,Primer parcial,Energia,Mateo',
    ].join('\n');
    const preview = parseCalendarCsv(csv, { timezone: TZ });
    expect(preview.warnings).toEqual([]);
    expect(preview.items.map((i) => i.event.studentNames)).toEqual([['Sofia'], ['Mateo']]);
  });

  it('BE-CAL-02 gives the same sourceRef when the same file is imported again', () => {
    const a = parseCalendarCsv(fixture('valid.csv'), { timezone: TZ });
    const b = parseCalendarCsv(fixture('valid.csv'), { timezone: TZ });
    expect(b.items.map((i) => i.event.sourceRef)).toEqual(a.items.map((i) => i.event.sourceRef));
  });

  it('BE-CAL-04 reads an Excel export: BOM, ";" delimiter, CRLF, accented headers', () => {
    const preview = parseCalendarCsv(fixture('excel-semicolon.csv'), { timezone: TZ });
    expect(preview.errors).toEqual([]);
    expect(preview.items).toHaveLength(2);
    expect(preview.items[0]?.event).toMatchObject({
      type: 'exam',
      subjectCode: 'math',
      topics: ['Fracciones', 'Decimales'],
      studentNames: ['Sofía'],
    });
    expect(preview.items[1]).toMatchObject({
      row: 3,
      event: { type: 'project', subjectCode: 'spanish', title: 'Lectura: capítulo 1; resumen' },
    });
  });

  it('BE-CAL-04 returns row-level errors for the preview and keeps valid rows', () => {
    const preview = parseCalendarCsv(fixture('errors.csv'), { timezone: TZ });
    expect(preview.errors).toEqual([
      { row: 2, code: 'missing_date', field: 'fecha' },
      { row: 3, code: 'invalid_date', field: 'fecha' },
      { row: 4, code: 'invalid_date', field: 'fecha' },
      { row: 5, code: 'invalid_time', field: 'hora' },
      { row: 6, code: 'missing_type', field: 'tipo' },
      { row: 7, code: 'unknown_type', field: 'tipo' },
      { row: 8, code: 'missing_title', field: 'titulo' },
      { row: 9, code: 'invalid_row' },
      { row: 10, code: 'invalid_date', field: 'fecha' },
      { row: 10, code: 'invalid_time', field: 'hora' },
      { row: 10, code: 'unknown_type', field: 'tipo' },
      { row: 10, code: 'missing_title', field: 'titulo' },
    ]);
    expect(preview.items).toHaveLength(1);
    expect(preview.items[0]?.row).toBe(11);
  });

  it('BE-CAL-04 reports file-level problems', () => {
    expect(parseCalendarCsv('', { timezone: TZ }).errors).toEqual([
      { row: null, code: 'empty_file' },
    ]);
    expect(parseCalendarCsv(fixture('missing-columns.csv'), { timezone: TZ }).errors).toEqual([
      { row: null, code: 'missing_columns', field: 'tipo' },
    ]);
    expect(parseCalendarCsv('fecha,tipo,titulo\n', { timezone: TZ }).errors).toEqual([
      { row: null, code: 'no_events' },
    ]);
    const many = ['fecha,tipo,titulo', '01/03/2027,examen,a', '02/03/2027,examen,b'].join('\n');
    expect(parseCalendarCsv(many, { timezone: TZ, maxRows: 1 }).errors).toEqual([
      { row: null, code: 'too_many_rows' },
    ]);
    expect(parseCalendarCsv(many, { timezone: TZ, maxBytes: 10 }).errors).toEqual([
      { row: null, code: 'file_too_large' },
    ]);
  });

  it('BE-CAL-04 rejects titles over 200 characters and truncates long topics', () => {
    const csv = `fecha,tipo,titulo,temas\n01/03/2027,examen,${'x'.repeat(201)},\n02/03/2027,examen,ok,${'t'.repeat(250)}`;
    const preview = parseCalendarCsv(csv, { timezone: TZ });
    expect(preview.errors).toEqual([{ row: 2, code: 'title_too_long', field: 'titulo' }]);
    expect(preview.warnings).toEqual([{ row: 3, code: 'text_truncated', field: 'temas' }]);
    expect(preview.items[0]?.event.topics?.[0]).toHaveLength(200);
  });

  it('BE-CAL-04 uses the family timezone, not the server timezone', () => {
    const csv = 'fecha,hora,tipo,titulo\n2027-07-01,09:00,examen,Examen';
    const ny = parseCalendarCsv(csv, { timezone: 'America/New_York' }); // UTC-4 in July (DST)
    expect(ny.items[0]?.event.startsAt.toISOString()).toBe('2027-07-01T13:00:00.000Z');
  });
});

describe('BE-CAL-04 shipped CSV template', () => {
  it('BE-CAL-04 has the template columns and imports without errors', () => {
    const content = readFileSync(CSV_TEMPLATE_PATH, 'utf8');
    const header = readCsvRecords(stripBom(content))[0]?.cells;
    expect(header).toEqual([...CSV_TEMPLATE_COLUMNS]);
    const preview = parseCalendarCsv(content, { timezone: TZ });
    expect(preview.errors).toEqual([]);
    expect(preview.warnings).toEqual([]);
    expect(preview.items.length).toBeGreaterThan(0);
  });
});
