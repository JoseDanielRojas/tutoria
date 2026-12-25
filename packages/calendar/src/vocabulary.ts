// Spanish vocabulary of the CSV template and of school iCal feeds: event types and
// subjects. Matching is accent- and case-insensitive. Subject codes follow
// `subjects.code` (supabase seed). The API may refine subjects with the AI
// classifier [BE-CAL-03] when none is recognized here.
import type { EventType } from './types.ts';

/** Removes a leading UTF-8 byte order mark (Excel adds one to CSV exports). */
export function stripBom(s: string): string {
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}

/** Lowercase, no accents, single spaces, trimmed. */
export function normalizeWord(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();
}

const TYPE_WORDS: Record<EventType, readonly string[]> = {
  exam: ['examen', 'examenes', 'prueba', 'pruebas', 'quiz', 'parcial', 'evaluacion', 'exam'],
  assignment: ['tarea', 'tareas', 'asignacion', 'deber', 'deberes', 'assignment', 'homework'],
  project: ['proyecto', 'proyectos', 'project'],
  holiday: ['feriado', 'asueto', 'vacaciones', 'dia libre', 'libre', 'holiday'],
  meeting: ['reunion', 'reunion de padres', 'meeting'],
  activity: ['actividad', 'evento', 'paseo', 'gira', 'activity', 'event'],
  notice: ['aviso', 'comunicado', 'circular', 'notice'],
};

const SUBJECT_WORDS: Record<string, readonly string[]> = {
  math: ['matematicas', 'matematica', 'mate', 'math'],
  spanish: ['espanol', 'castellano', 'lengua', 'spanish'],
  social_studies: ['estudios sociales', 'sociales', 'social studies', 'social_studies'],
  science: ['ciencias', 'ciencia', 'ciencias naturales', 'science'],
  english: ['ingles', 'english'],
  french: ['frances', 'french'],
};

// Type words too ambiguous inside free text: "Lectura libre" is not a holiday ("día libre" is).
const AMBIGUOUS_TYPE_IN_TEXT = new Set(['libre']);

// Words too ambiguous to detect a subject inside free text (titles).
const AMBIGUOUS_IN_TEXT = new Set(['mate', 'lengua', 'ciencia', 'math', 'science', 'english']);

/** Maps a whole cell (`tipo` column) to an event type. */
export function eventTypeFromCell(raw: string): EventType | null {
  const w = normalizeWord(raw);
  if (w === '') return null;
  for (const [type, words] of Object.entries(TYPE_WORDS) as [EventType, readonly string[]][]) {
    if (words.includes(w)) return type;
  }
  return null;
}

/** Maps a whole cell (`materia` column) to a subject code. */
export function subjectCodeFromCell(raw: string): string | null {
  const w = normalizeWord(raw);
  if (w === '') return null;
  for (const [code, words] of Object.entries(SUBJECT_WORDS)) {
    if (words.includes(w)) return code;
  }
  return null;
}

function containsPhrase(text: string, phrase: string): boolean {
  return ` ${text} `.includes(` ${phrase} `);
}

/** Infers an event type from a title or category text; null when nothing matches. */
export function eventTypeFromText(raw: string): EventType | null {
  const text = normalizeWord(raw);
  // Order matters: an "examen" titled "Entrega de proyecto" is still a project, etc.
  const order: EventType[] = ['exam', 'project', 'assignment', 'holiday', 'meeting', 'notice'];
  for (const type of order) {
    const words = TYPE_WORDS[type].filter((w) => !AMBIGUOUS_TYPE_IN_TEXT.has(w));
    if (words.some((w) => containsPhrase(text, w))) return type;
  }
  return null;
}

/** Detects an unambiguous subject name inside free text (iCal titles). */
export function subjectCodeFromText(raw: string): string | null {
  const text = normalizeWord(raw);
  for (const [code, words] of Object.entries(SUBJECT_WORDS)) {
    if (words.some((w) => !AMBIGUOUS_IN_TEXT.has(w) && containsPhrase(text, w))) return code;
  }
  return null;
}
