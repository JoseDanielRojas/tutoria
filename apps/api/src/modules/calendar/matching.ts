// Matching imported/synced events to the family's catalog [BE-CAL-02] [BE-CAL-03] [BE-CAL-04]:
// subject code → subjects.id, `estudiantes` names → students, `temas` → the targeted students'
// topics. Pure (no I/O); the caller loads the catalog.
import type { ImportIssue } from '@tutoria/contracts';
import type { NormalizedEvent } from '@tutoria/calendar';

export interface MatchCatalog {
  subjects: readonly { id: string; code: string }[];
  students: readonly { id: string; displayName: string }[];
  topics: readonly { id: string; studentId: string; subjectId: string; title: string }[];
}

export interface MatchedEvent {
  subjectId: string | null;
  studentIds: string[];
  topicIds: string[];
  /** `temas` that matched no topic of the targeted students. */
  topicLabels: string[];
  /** Whether the event named its students explicitly (CSV `estudiantes`). */
  explicitStudents: boolean;
  status: 'proposed' | 'confirmed';
  warnings: ImportIssue[];
}

/** Event types whose subject matters for study planning: unknown subject → `proposed`. */
const SUBJECT_REQUIRED = new Set(['exam', 'assignment', 'project']);

/** Lowercase, no accents, single spaces: "Matemáticas  I" → "matematicas i". */
export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Status rule for BE-CAL-03: exams, assignments and projects without a detected subject wait
 * for the guardian's confirmation.
 */
export function statusFor(type: string, subjectId: string | null): 'proposed' | 'confirmed' {
  return SUBJECT_REQUIRED.has(type) && subjectId === null ? 'proposed' : 'confirmed';
}

export function matchEvent(
  event: Pick<NormalizedEvent, 'type' | 'subjectCode' | 'topics' | 'studentNames'>,
  catalog: MatchCatalog,
  options: { row: number | null; defaultStudentIds: readonly string[] },
): MatchedEvent {
  const warnings: ImportIssue[] = [];
  const subjectId =
    event.subjectCode === undefined
      ? null
      : (catalog.subjects.find((s) => s.code === event.subjectCode)?.id ?? null);

  let studentIds = [...options.defaultStudentIds];
  const names = event.studentNames ?? [];
  let explicitStudents = false;
  if (names.length > 0) {
    const matched = new Set<string>();
    for (const name of names) {
      const n = normalizeText(name);
      const hits = catalog.students.filter((s) => normalizeText(s.displayName) === n);
      if (hits.length === 0) warnings.push({ row: options.row, code: 'student_not_recognized' });
      for (const s of hits) matched.add(s.id);
    }
    if (matched.size > 0) {
      studentIds = [...matched];
      explicitStudents = true;
    }
  }

  const topicIds = new Set<string>();
  const topicLabels: string[] = [];
  for (const label of event.topics ?? []) {
    const n = normalizeText(label);
    const hits = catalog.topics.filter(
      (t) =>
        studentIds.includes(t.studentId) &&
        (subjectId === null || t.subjectId === subjectId) &&
        normalizeText(t.title) === n,
    );
    if (hits.length === 0) {
      topicLabels.push(label);
      warnings.push({ row: options.row, code: 'topic_not_matched' });
    }
    for (const t of hits) topicIds.add(t.id);
  }

  return {
    subjectId,
    studentIds,
    topicIds: [...topicIds],
    topicLabels,
    explicitStudents,
    status: statusFor(event.type, subjectId),
    warnings,
  };
}
