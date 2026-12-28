import { describe, expect, it } from 'vitest';

import {
  blankMatches,
  gradeFillBlanks,
  gradeMatching,
  gradeMathAnswer,
  gradeMultipleChoice,
  gradeOrdering,
  gradeSingleChoice,
  gradeTrueFalse,
  graderKindFor,
  normalizeText,
} from './rule-graders.ts';

describe('BE-GRD-01 choice graders', () => {
  it('BE-GRD-01 single_choice: only the key option', () => {
    expect(gradeSingleChoice('b', ['b'])).toEqual({ correct: true, score: 1 });
    expect(gradeSingleChoice('b', ['a'])).toEqual({ correct: false, score: 0 });
    expect(gradeSingleChoice('b', ['a', 'b'])).toEqual({ correct: false, score: 0 });
    expect(gradeSingleChoice('b', [])).toEqual({ correct: false, score: 0 });
  });

  it('BE-GRD-01 multiple_choice: exact set for correct, partial score otherwise', () => {
    expect(gradeMultipleChoice(['a', 'c'], ['c', 'a'])).toEqual({ correct: true, score: 1 });
    expect(gradeMultipleChoice(['a', 'c'], ['a'])).toEqual({ correct: false, score: 0.5 });
    expect(gradeMultipleChoice(['a', 'c'], ['a', 'b'])).toEqual({ correct: false, score: 0 });
    expect(gradeMultipleChoice(['a', 'c'], ['a', 'b', 'c'])).toEqual({
      correct: false,
      score: 0.5,
    });
    expect(gradeMultipleChoice(['a', 'c'], ['b', 'd'])).toEqual({ correct: false, score: 0 });
    expect(gradeMultipleChoice([], [])).toEqual({ correct: true, score: 1 });
    expect(gradeMultipleChoice([], ['a'])).toEqual({ correct: false, score: 0 });
  });

  it('BE-GRD-01 true_false_justify: the choice part', () => {
    expect(gradeTrueFalse(true, true)).toEqual({ correct: true, score: 1 });
    expect(gradeTrueFalse(true, false)).toEqual({ correct: false, score: 0 });
  });
});

describe('BE-GRD-01 fill_blanks normalization', () => {
  it('BE-GRD-01 ignores case, extra spaces, trailing punctuation and accents by default', () => {
    expect(normalizeText('  El   Sol. ')).toBe('el sol');
    expect(normalizeText('¿Cómo?')).toBe('como');
    expect(normalizeText('ÁRBOL')).toBe('arbol');
    expect(normalizeText('pingüino')).toBe('pinguino');
  });

  it('BE-GRD-01 keeps ñ even when accents are ignored', () => {
    expect(normalizeText('Niño')).toBe('niño');
    expect(normalizeText('NIÑO', { caseSensitive: true })).toBe('NIÑO');
    expect(blankMatches('niño', 'nino')).toBe(false);
  });

  it('BE-GRD-01 Spanish orthography questions keep accents', () => {
    expect(blankMatches('árbol', 'arbol', { keepAccents: true })).toBe(false);
    expect(blankMatches('árbol', 'Árbol', { keepAccents: true })).toBe(true);
    expect(blankMatches('árbol', 'arbol')).toBe(true);
  });

  it('BE-GRD-01 case-sensitive when configured', () => {
    expect(blankMatches('París', 'parís', { caseSensitive: true, keepAccents: true })).toBe(false);
  });

  it('BE-GRD-01 accepts alternatives and numeric equivalents', () => {
    expect(blankMatches(['Costa Rica', 'CR'], 'cr')).toBe(true);
    expect(blankMatches('0.5', '0,5')).toBe(true);
    expect(blankMatches('1/2', '0.5')).toBe(true);
    expect(blankMatches('3', 'tres')).toBe(false);
    expect(blankMatches('3', '4')).toBe(false);
  });

  it('BE-GRD-01 score is the fraction of blanks right', () => {
    expect(gradeFillBlanks(['agua', ['dos', '2']], ['Agua', '2'])).toEqual({
      correct: true,
      score: 1,
      blanks: [true, true],
    });
    expect(gradeFillBlanks(['agua', 'sol'], ['agua'])).toEqual({
      correct: false,
      score: 0.5,
      blanks: [true, false],
    });
    expect(gradeFillBlanks([], [])).toEqual({ correct: true, score: 1, blanks: [] });
  });
});

describe('BE-GRD-01 ordering and matching', () => {
  it('BE-GRD-01 ordering: fraction of items in place', () => {
    expect(gradeOrdering(['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd'])).toEqual({
      correct: true,
      score: 1,
    });
    expect(gradeOrdering(['a', 'b', 'c', 'd'], ['a', 'b', 'd', 'c'])).toEqual({
      correct: false,
      score: 0.5,
    });
    expect(gradeOrdering(['a', 'b'], ['a'])).toEqual({ correct: false, score: 0 });
    expect(gradeOrdering(['a', 'b'], ['a', 'x'])).toEqual({ correct: false, score: 0 });
    expect(gradeOrdering(['a', 'b'], ['a', 'b', 'b'])).toEqual({ correct: false, score: 0 });
    expect(gradeOrdering([], [])).toEqual({ correct: true, score: 1 });
  });

  it('BE-GRD-01 matching: fraction of key pairs; extras make it incorrect', () => {
    const key = [
      ['1', 'a'],
      ['2', 'b'],
    ] as const;
    expect(
      gradeMatching(key, [
        ['2', 'b'],
        ['1', 'a'],
      ]),
    ).toEqual({ correct: true, score: 1 });
    expect(
      gradeMatching(key, [
        ['1', 'b'],
        ['2', 'b'],
      ]),
    ).toEqual({ correct: false, score: 0.5 });
    expect(
      gradeMatching(key, [
        ['1', 'a'],
        ['2', 'b'],
        ['3', 'c'],
      ]),
    ).toEqual({ correct: false, score: 1 });
    expect(
      gradeMatching(key, [
        ['1', 'a'],
        ['1', 'b'],
        ['2', 'b'],
      ]),
    ).toEqual({ correct: false, score: 1 });
    expect(gradeMatching([], [])).toEqual({ correct: true, score: 1 });
  });
});

describe('BE-GRD-02 math answers', () => {
  it('BE-GRD-02 any accepted expression counts', () => {
    expect(gradeMathAnswer('3/4', '0,75')).toEqual({ correct: true, score: 1 });
    expect(gradeMathAnswer(['x = 2', 'x = -2'], '-2')).toEqual({ correct: true, score: 1 });
    expect(gradeMathAnswer('1/3', '0.33')).toEqual({ correct: false, score: 0 });
    expect(gradeMathAnswer('1/2', '2/4', { requireReducedFraction: true })).toEqual({
      correct: false,
      score: 0,
    });
  });
});

describe('BE-GRD-01 BE-GRD-03 grader routing', () => {
  it('BE-GRD-01 rule graders, math grader and LLM grader by question type', () => {
    expect(graderKindFor('single_choice')).toBe('rule');
    expect(graderKindFor('multiple_choice')).toBe('rule');
    expect(graderKindFor('true_false_justify')).toBe('rule');
    expect(graderKindFor('fill_blanks')).toBe('rule');
    expect(graderKindFor('ordering')).toBe('rule');
    expect(graderKindFor('matching')).toBe('rule');
    expect(graderKindFor('math_procedure')).toBe('math');
    expect(graderKindFor('short_answer', { mathKey: true })).toBe('math');
    expect(graderKindFor('short_answer')).toBe('llm');
    expect(graderKindFor('open_answer')).toBe('llm');
    expect(graderKindFor('photo_answer')).toBe('llm');
  });
});
