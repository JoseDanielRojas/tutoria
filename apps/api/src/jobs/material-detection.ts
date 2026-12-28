// Combines per-page extraction results into one material detection (BE-ING-02..04, BE-ING-07).
// Pure: no I/O.
import { MIN_LEGIBILITY, type ExtractionResult } from '@tutoria/ai';
import { MAX_OBJECTIVES, MaterialWarning, type MaterialDetection } from '@tutoria/contracts';

export interface PageExtraction {
  pageNumber: number;
  result: ExtractionResult;
}

export interface DetectionInput {
  pages: readonly PageExtraction[];
  subjects: ReadonlyArray<{ id: string; code: string }>;
  /** `materials.subject_id` from the user's hint: wins over the model's guess. */
  hintSubjectId: string | null;
  /** Template ids that were offered to the model (BE-ING-07); anything else is dropped. */
  templateTopicIds: ReadonlySet<string>;
  templateObjectiveIds: ReadonlySet<string>;
}

export function normalizeTitle(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Detection without the topic proposal (the caller matches existing topics, BE-ING-04). */
export function buildDetection(input: DetectionInput): Omit<MaterialDetection, 'proposal'> {
  const pages = [...input.pages].sort((a, b) => a.pageNumber - b.pageNumber);
  const first = pages[0];
  if (!first) throw new Error('buildDetection: no pages');

  let subject = input.subjects.find((s) => s.id === input.hintSubjectId) ?? null;
  if (!subject) {
    const votes = new Map<string, number>();
    for (const p of pages) {
      const code = p.result.subjectGuess;
      if (code !== null) votes.set(code, (votes.get(code) ?? 0) + 1);
    }
    let best: string | null = null;
    for (const [code, n] of votes) if (best === null || n > (votes.get(best) ?? 0)) best = code;
    subject = input.subjects.find((s) => s.code === best) ?? null;
  }

  const titleSource = pages.find((p) => p.result.legibility >= MIN_LEGIBILITY) ?? first;

  const seen = new Set<string>();
  const objectives: MaterialDetection['objectives'] = [];
  for (const p of pages) {
    for (const o of p.result.objectives) {
      const key = normalizeTitle(o.title);
      if (key === '' || seen.has(key) || objectives.length >= MAX_OBJECTIVES) continue;
      seen.add(key);
      objectives.push({
        title: o.title.trim(),
        templateObjectiveId:
          o.templateObjectiveId !== undefined &&
          input.templateObjectiveIds.has(o.templateObjectiveId)
            ? o.templateObjectiveId
            : null,
      });
    }
  }

  const templateTopicId =
    pages
      .map((p) => p.result.templateTopicId)
      .find((id): id is string => id !== undefined && input.templateTopicIds.has(id)) ?? null;

  const warnings = new Set(pages.flatMap((p) => p.result.warnings));
  return {
    subjectId: subject?.id ?? null,
    subjectCode: subject?.code ?? null,
    topicTitle: titleSource.result.topicGuess.trim(),
    objectives,
    legibility: Math.min(...pages.map((p) => p.result.legibility)),
    language: first.result.language,
    // BE-ING-03: ILLEGIBLE_PAGE is already added per page by extractPage below 0.5.
    warnings: MaterialWarning.options.filter((w) => warnings.has(w)),
    templateTopicId,
    pages: pages.map((p) => ({ pageNumber: p.pageNumber, legibility: p.result.legibility })),
  };
}
