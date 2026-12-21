import { describe, expect, it } from 'vitest';

import {
  assessmentScore,
  assessmentSize,
  fillFromBank,
  nextDifficulty,
  outcomesByObjective,
  planAssessment,
  startDifficulty,
  type PlanObjective,
} from './assessment.ts';

const obj = (id: string, masteryScore = 0, difficulty: 1 | 2 | 3 = 2): PlanObjective => ({
  objectiveId: id,
  masteryScore,
  difficulty,
});

describe('BE-GRD-05 adaptive difficulty', () => {
  it('BE-GRD-05 correct → +1, wrong → −1, clamped to 1-3', () => {
    expect(nextDifficulty(1, true)).toBe(2);
    expect(nextDifficulty(2, true)).toBe(3);
    expect(nextDifficulty(3, true)).toBe(3);
    expect(nextDifficulty(3, false)).toBe(2);
    expect(nextDifficulty(1, false)).toBe(1);
  });

  it('BE-GRD-05 starts from the last answer on the objective, else the middle', () => {
    expect(startDifficulty(null)).toBe(2);
    expect(startDifficulty({ difficulty: 2, correct: false })).toBe(1);
    expect(startDifficulty({ difficulty: 2, correct: true })).toBe(3);
  });
});

describe('BE-GRD-05 assessment plan', () => {
  it('BE-GRD-05 has 5-10 items and at least one per pillar', () => {
    expect(assessmentSize(0)).toBe(0);
    expect(assessmentSize(1)).toBe(5);
    expect(assessmentSize(3)).toBe(6);
    expect(assessmentSize(6)).toBe(10);
    expect(assessmentSize(12)).toBe(12);
  });

  it('BE-GRD-05 covers every pillar, gives extra slots to the weakest and mixes types', () => {
    const slots = planAssessment({
      objectives: [obj('a', 90), obj('b', 10), obj('c', 50, 1)],
      isMath: false,
    });
    expect(slots).toHaveLength(6);
    expect(new Set(slots.map((s) => s.objectiveId))).toEqual(new Set(['a', 'b', 'c']));
    expect(slots.filter((s) => s.objectiveId === 'b')).toHaveLength(2);
    expect(slots.filter((s) => s.objectiveId === 'c').every((s) => s.difficulty === 1)).toBe(true);
    expect(new Set(slots.map((s) => s.type)).size).toBeGreaterThan(3);
    expect(slots.map((s) => s.position)).toEqual([0, 1, 2, 3, 4, 5]);
    // Round robin: the first three slots are one per pillar.
    expect(slots.slice(0, 3).map((s) => s.objectiveId)).toEqual(['a', 'b', 'c']);
  });

  it('BE-GRD-05 a single pillar still gets 5 items; math uses math types', () => {
    const slots = planAssessment({ objectives: [obj('a')], isMath: true });
    expect(slots).toHaveLength(5);
    expect(slots.map((s) => s.type)).toContain('math_procedure');
    expect(planAssessment({ objectives: [], isMath: true })).toEqual([]);
  });
});

describe('BE-GRD-07 question bank', () => {
  it('BE-GRD-07 reuses unseen questions of the same objective, nearest difficulty first', () => {
    const slots = planAssessment({ objectives: [obj('a'), obj('b')], isMath: false });
    const filled = fillFromBank(slots, [
      { questionId: 'q1', objectiveId: 'a', type: 'ordering', difficulty: 3 },
      { questionId: 'q2', objectiveId: 'a', type: 'matching', difficulty: 2 },
      { questionId: 'q3', objectiveId: 'z', type: 'matching', difficulty: 2 },
    ]);
    const a = filled.filter((s) => s.objectiveId === 'a');
    expect(a.map((s) => s.questionId).slice(0, 2)).toEqual(['q2', 'q1']);
    expect(a[0]).toMatchObject({ type: 'matching', difficulty: 2 });
    expect(a[1]).toMatchObject({ type: 'ordering', difficulty: 3 });
    expect(filled.filter((s) => s.objectiveId === 'b').every((s) => s.questionId === null)).toBe(
      true,
    );
    expect(filled.map((s) => s.questionId)).not.toContain('q3');
  });
});

describe('BE-GRD-05 results per pillar', () => {
  it('BE-GRD-05 averages items per objective; unanswered counts as 0', () => {
    const items = [
      { objectiveId: 'a', score: 1 },
      { objectiveId: 'b', score: 0.5 },
      { objectiveId: 'a', score: null },
      { objectiveId: 'a', score: 1 },
    ];
    expect(outcomesByObjective(items)).toEqual([
      { objectiveId: 'a', items: 3, answered: 2, result: 0.667 },
      { objectiveId: 'b', items: 1, answered: 1, result: 0.5 },
    ]);
    expect(assessmentScore(items)).toBe(62.5);
    expect(assessmentScore([])).toBe(0);
  });
});
