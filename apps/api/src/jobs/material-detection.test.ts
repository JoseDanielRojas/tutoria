import type { ExtractionResult } from '@tutoria/ai';
import { describe, expect, it } from 'vitest';
import { buildDetection } from './material-detection.ts';

const MATH = { id: '00000000-0000-0000-0000-00000000000a', code: 'math' };
const SPANISH = { id: '00000000-0000-0000-0000-00000000000b', code: 'spanish' };
const T_TOPIC = '00000000-0000-0000-0000-0000000000f1';
const T_OBJ = '00000000-0000-0000-0000-0000000000f2';

function page(overrides: Partial<ExtractionResult> = {}): ExtractionResult {
  return {
    text: 'texto',
    legibility: 0.9,
    language: 'es',
    subjectGuess: 'math',
    topicGuess: 'Fracciones',
    objectives: [{ title: 'Identificar' }, { title: 'Comparar' }, { title: 'Simplificar' }],
    warnings: [],
    ...overrides,
  };
}

const base = {
  subjects: [MATH, SPANISH],
  hintSubjectId: null,
  templateTopicIds: new Set([T_TOPIC]),
  templateObjectiveIds: new Set([T_OBJ]),
};

describe('BE-ING-02 BE-ING-03 BE-ING-07 buildDetection', () => {
  it('BE-ING-02 merges pages: majority subject, deduplicated objectives (max 6), min legibility', () => {
    const d = buildDetection({
      ...base,
      pages: [
        { pageNumber: 2, result: page({ subjectGuess: 'spanish', legibility: 0.7 }) },
        {
          pageNumber: 1,
          result: page({
            objectives: [
              { title: 'Identificar' },
              { title: ' identificar ' },
              { title: 'Ordenar' },
              { title: 'Sumar' },
              { title: 'Restar' },
              { title: 'Representar' },
            ],
          }),
        },
        { pageNumber: 3, result: page() },
      ],
    });
    expect(d.subjectCode).toBe('math');
    expect(d.subjectId).toBe(MATH.id);
    expect(d.objectives.map((o) => o.title)).toEqual([
      'Identificar',
      'Ordenar',
      'Sumar',
      'Restar',
      'Representar',
      'Comparar',
    ]);
    expect(d.legibility).toBe(0.7);
    expect(d.pages).toEqual([
      { pageNumber: 1, legibility: 0.9 },
      { pageNumber: 2, legibility: 0.7 },
      { pageNumber: 3, legibility: 0.9 },
    ]);
  });

  it('BE-ING-03 keeps ILLEGIBLE_PAGE and takes the title from a legible page', () => {
    const d = buildDetection({
      ...base,
      pages: [
        {
          pageNumber: 1,
          result: page({ legibility: 0.2, topicGuess: '???', warnings: ['ILLEGIBLE_PAGE'] }),
        },
        { pageNumber: 2, result: page({ topicGuess: 'Fracciones equivalentes' }) },
      ],
    });
    expect(d.warnings).toEqual(['ILLEGIBLE_PAGE']);
    expect(d.topicTitle).toBe('Fracciones equivalentes');
    expect(d.legibility).toBe(0.2);
  });

  it('the subject hint wins over the model guess; unknown guesses give no subject', () => {
    expect(
      buildDetection({
        ...base,
        hintSubjectId: SPANISH.id,
        pages: [{ pageNumber: 1, result: page() }],
      }).subjectCode,
    ).toBe('spanish');
    expect(
      buildDetection({ ...base, pages: [{ pageNumber: 1, result: page({ subjectGuess: null }) }] })
        .subjectId,
    ).toBeNull();
  });

  it('BE-ING-07 keeps only template ids that were offered', () => {
    const d = buildDetection({
      ...base,
      pages: [
        {
          pageNumber: 1,
          result: page({
            templateTopicId: T_TOPIC,
            objectives: [
              { title: 'Uno', templateObjectiveId: T_OBJ },
              { title: 'Dos', templateObjectiveId: 'made-up' },
              { title: 'Tres' },
            ],
          }),
        },
      ],
    });
    expect(d.templateTopicId).toBe(T_TOPIC);
    expect(d.objectives.map((o) => o.templateObjectiveId)).toEqual([T_OBJ, null, null]);
    const other = buildDetection({
      ...base,
      pages: [{ pageNumber: 1, result: page({ templateTopicId: 'made-up' }) }],
    });
    expect(other.templateTopicId).toBeNull();
  });
});
