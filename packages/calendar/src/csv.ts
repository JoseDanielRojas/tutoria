// CSV template import [BE-CAL-04]: `fecha,hora,tipo,materia,titulo,temas,estudiantes`.
//
// Template (templates/plantilla-calendario.csv):
//   fecha        required  YYYY-MM-DD or DD/MM/YYYY (family timezone)
//   hora         optional  HH:MM 24 h (or 7:30 am / 2:00 p. m.); empty = all-day event
//   tipo         required  examen | tarea | proyecto | feriado | reunión | actividad | aviso
//   materia      optional  Matemáticas | Español | Estudios Sociales | Ciencias | Inglés | Francés
//   titulo       required  up to 200 characters
//   temas        optional  evaluated topics separated by ";"
//   estudiantes  optional  student names separated by ";"; empty = every student
// The delimiter can be "," or ";" (Excel in Spanish exports with ";"); a UTF-8 BOM is
// ignored; headers are matched without accents or case.
import { hashSourceRef } from './source-ref.ts';
import { parseDateCell, parseTimeCell, startOfDayUtc, wallTimeToUtc } from './time.ts';
import type { ImportIssue, ImportPreview, NormalizedEvent } from './types.ts';
import { TITLE_MAX, TOPIC_MAX } from './types.ts';
import { eventTypeFromCell, normalizeWord, stripBom, subjectCodeFromCell } from './vocabulary.ts';

export const CSV_TEMPLATE_COLUMNS = [
  'fecha',
  'hora',
  'tipo',
  'materia',
  'titulo',
  'temas',
  'estudiantes',
] as const;
type CsvColumn = (typeof CSV_TEMPLATE_COLUMNS)[number];
const REQUIRED_COLUMNS: readonly CsvColumn[] = ['fecha', 'tipo', 'titulo'];

export const CSV_MAX_BYTES = 1_000_000;
export const CSV_MAX_ROWS = 2_000;

export interface CsvRecord {
  /** 1-based line where the record starts. */
  line: number;
  cells: string[];
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const counts = [',', ';', '\t'].map((d) => ({ d, n: firstLine.split(d).length - 1 }));
  counts.sort((a, b) => b.n - a.n);
  return counts[0] && counts[0].n > 0 ? counts[0].d : ',';
}

/** RFC 4180 reader: quoted fields, doubled quotes, CRLF/LF, newlines inside quotes. */
export function readCsvRecords(text: string, delimiter = detectDelimiter(text)): CsvRecord[] {
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let cell = '';
  let inQuotes = false;
  let line = 1;
  let recordLine = 1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') line++;
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell.trim() === '') {
      cell = '';
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      cells.push(cell);
      records.push({ line: recordLine, cells });
      cells = [];
      cell = '';
      line++;
      recordLine = line;
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || cells.length > 0) {
    cells.push(cell);
    records.push({ line: recordLine, cells });
  }
  return records;
}

function splitList(raw: string, separators: RegExp): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(separators)) {
    const v = part.trim();
    if (v !== '' && !seen.has(v.toLowerCase())) {
      seen.add(v.toLowerCase());
      out.push(v);
    }
  }
  return out;
}

function isoDate(d: { year: number; month: number; day: number }): string {
  return `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
}

export interface CsvParseOptions {
  timezone: string;
  maxRows?: number;
  maxBytes?: number;
}

/** Parses the CSV template into events plus row-level errors/warnings for the preview. */
export function parseCalendarCsv(content: string, options: CsvParseOptions): ImportPreview {
  const errors: ImportIssue[] = [];
  const warnings: ImportIssue[] = [];
  const items: ImportPreview['items'] = [];
  const maxRows = options.maxRows ?? CSV_MAX_ROWS;

  if (Buffer.byteLength(content, 'utf8') > (options.maxBytes ?? CSV_MAX_BYTES)) {
    return { items, errors: [{ row: null, code: 'file_too_large' }], warnings };
  }
  const text = stripBom(content);
  const records = readCsvRecords(text).filter((r) => r.cells.some((c) => c.trim() !== ''));
  const header = records.shift();
  if (!header) return { items, errors: [{ row: null, code: 'empty_file' }], warnings };

  const index = new Map<CsvColumn, number>();
  header.cells.forEach((name, i) => {
    const col = CSV_TEMPLATE_COLUMNS.find((c) => c === normalizeWord(name));
    if (col && !index.has(col)) index.set(col, i);
  });
  const missing = REQUIRED_COLUMNS.filter((c) => !index.has(c));
  if (missing.length > 0) {
    return {
      items,
      errors: [{ row: null, code: 'missing_columns', field: missing.join(',') }],
      warnings,
    };
  }
  if (records.length === 0) return { items, errors: [{ row: null, code: 'no_events' }], warnings };
  if (records.length > maxRows) {
    return { items, errors: [{ row: null, code: 'too_many_rows' }], warnings };
  }

  const seen = new Set<string>();
  for (const record of records) {
    const row = record.line;
    const get = (col: CsvColumn): string => {
      const i = index.get(col);
      return i === undefined ? '' : (record.cells[i] ?? '').trim();
    };
    if (record.cells.length > header.cells.length) {
      errors.push({ row, code: 'invalid_row' });
      continue;
    }
    const rowErrors: ImportIssue[] = [];

    const dateRaw = get('fecha');
    const date = dateRaw === '' ? null : parseDateCell(dateRaw);
    if (dateRaw === '') rowErrors.push({ row, code: 'missing_date', field: 'fecha' });
    else if (!date) rowErrors.push({ row, code: 'invalid_date', field: 'fecha' });

    const timeRaw = get('hora');
    const time = timeRaw === '' ? null : parseTimeCell(timeRaw);
    if (timeRaw !== '' && !time) rowErrors.push({ row, code: 'invalid_time', field: 'hora' });

    const typeRaw = get('tipo');
    const type = eventTypeFromCell(typeRaw);
    if (typeRaw === '') rowErrors.push({ row, code: 'missing_type', field: 'tipo' });
    else if (!type) rowErrors.push({ row, code: 'unknown_type', field: 'tipo' });

    const title = get('titulo').replace(/\s+/g, ' ');
    if (title === '') rowErrors.push({ row, code: 'missing_title', field: 'titulo' });
    else if (title.length > TITLE_MAX) {
      rowErrors.push({ row, code: 'title_too_long', field: 'titulo' });
    }

    if (rowErrors.length > 0 || !date || !type) {
      errors.push(...rowErrors);
      continue;
    }

    const subjectRaw = get('materia');
    const subjectCode = subjectCodeFromCell(subjectRaw);
    if (subjectRaw !== '' && !subjectCode) {
      warnings.push({ row, code: 'subject_not_recognized', field: 'materia' });
    }

    let topics = splitList(get('temas'), /[;\n|]/);
    if (topics.some((t) => t.length > TOPIC_MAX)) {
      warnings.push({ row, code: 'text_truncated', field: 'temas' });
      topics = topics.map((t) => t.slice(0, TOPIC_MAX));
    }
    const studentNames = splitList(get('estudiantes'), /[;,|]/);

    // Students are part of the identity: two siblings can have the same exam at the same
    // time. Left out when empty so rows without the column keep their reference.
    const studentKey = studentNames.map(normalizeWord).sort().join(',');
    const sourceRef = hashSourceRef('csv', [
      isoDate(date),
      time ? `${time.hour}:${time.minute}` : '',
      type,
      subjectCode ?? normalizeWord(subjectRaw),
      normalizeWord(title),
      ...(studentKey === '' ? [] : [studentKey]),
    ]);
    if (seen.has(sourceRef)) {
      warnings.push({ row, code: 'duplicate' });
      continue;
    }
    seen.add(sourceRef);

    const event: NormalizedEvent = {
      sourceRef,
      type,
      title,
      startsAt: time
        ? wallTimeToUtc(
            { ...date, hour: time.hour, minute: time.minute, second: 0 },
            options.timezone,
          )
        : startOfDayUtc(date, options.timezone),
      allDay: !time,
      ...(subjectCode ? { subjectCode } : {}),
      ...(topics.length > 0 ? { topics } : {}),
      ...(studentNames.length > 0 ? { studentNames } : {}),
    };
    items.push({ row, event });
  }
  return { items, errors, warnings };
}
