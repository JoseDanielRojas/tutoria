import { describe, expect, it } from 'vitest';

import { recheckLlmGrade } from './llm-recheck.ts';

describe('BE-GRD-03 mathjs re-check of LLM grades', () => {
  it('BE-GRD-03 keeps a verdict whose computations are right', () => {
    const r = recheckLlmGrade(
      { correct: true, score: 0.9, computedValues: ['3/4 + 1/8 = 7/8', '7/8 = 0.875'] },
      { keyValue: '7/8', finalAnswer: '14/16' },
    );
    expect(r).toMatchObject({
      correct: true,
      score: 0.9,
      finalMatchesKey: true,
      overridden: false,
    });
    expect(r.computations.map((c) => c.ok)).toEqual([true, true]);
  });

  it('BE-GRD-03 overrides a correct verdict when a stated computation is wrong', () => {
    const r = recheckLlmGrade({ correct: true, score: 1, computedValues: ['3/4 + 1/8 = 4/12'] });
    expect(r).toMatchObject({ correct: false, score: 0.5, overridden: true });
  });

  it('BE-GRD-03 overrides a correct verdict when the final value does not match the key', () => {
    const r = recheckLlmGrade(
      { correct: true, score: 0.8, computedValues: [] },
      { keyValue: '7/8', finalAnswer: '5/8' },
    );
    expect(r).toMatchObject({ correct: false, score: 0.5, finalMatchesKey: false });
  });

  it('BE-GRD-03 never upgrades a wrong verdict and ignores prose and equations', () => {
    const r = recheckLlmGrade(
      { correct: false, score: 0.6, computedValues: ['x = 5', 'la mitad', '2+2'] },
      { keyValue: 'Costa Rica', finalAnswer: '7/8' },
    );
    expect(r).toMatchObject({
      correct: false,
      score: 0.6,
      overridden: false,
      finalMatchesKey: null,
    });
    expect(r.computations.map((c) => c.ok)).toEqual([null, null, null]);
  });
});
