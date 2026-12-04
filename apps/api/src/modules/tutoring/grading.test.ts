import type { UiQuestion } from '@tutoria/contracts';
import { describe, expect, it } from 'vitest';
import { combineLlmGrade, falseArithmetic, gradeDeterministic } from './grading.ts';
import { answeredQuestion } from './input.ts';
import { safetyOutcome } from './safety.ts';

const Q = '9a000000-0000-0000-0000-000000000001';
const question = (type: UiQuestion['type']): UiQuestion => ({
  kind: 'question',
  questionId: Q,
  type,
  stem: '…',
  difficulty: 1,
  allowPhoto: false,
  allowDictation: false,
});

describe('session answer grading (§7)', () => {
  it('BE-GRD-01 rule graders for choice, fill, order and match', () => {
    expect(
      gradeDeterministic(
        'single_choice',
        { correctOptionIds: ['a'] },
        { kind: 'choice', questionId: Q, optionIds: ['a'] },
      ),
    ).toMatchObject({ kind: 'graded', correct: true, score: 1, gradedBy: 'rule' });
    expect(
      gradeDeterministic(
        'fill_blanks',
        { blanks: ['Árbol'] },
        { kind: 'fill', questionId: Q, blanks: ['arbol'] },
      ),
    ).toMatchObject({ correct: true });
    expect(
      gradeDeterministic(
        'ordering',
        { order: ['a', 'b'] },
        { kind: 'order', questionId: Q, itemIds: ['b', 'a'] },
      ),
    ).toMatchObject({ correct: false, score: 0 });
    expect(
      gradeDeterministic(
        'matching',
        { pairs: [{ left: 'a', right: 'x' }] },
        { kind: 'match', questionId: Q, pairs: [['a', 'x']] },
      ),
    ).toMatchObject({ correct: true });
  });

  it('BE-GRD-01 a missing key part never grades as correct', () => {
    expect(
      gradeDeterministic('single_choice', {}, { kind: 'choice', questionId: Q, optionIds: ['a'] }),
    ).toMatchObject({ correct: false, score: 0 });
  });

  it('BE-GRD-02 math answers and typed steps are checked with mathjs, not the model', () => {
    expect(
      gradeDeterministic(
        'short_answer',
        { value: '3/4' },
        { kind: 'text', text: '0,75', via: 'keyboard' },
      ),
    ).toMatchObject({ kind: 'graded', correct: true, gradedBy: 'math' });
    expect(
      gradeDeterministic(
        'math_procedure',
        { value: 'x = 2' },
        { kind: 'steps', questionId: Q, steps: ['2x + 3 = 7', '2x = 4', 'x = 2'] },
      ),
    ).toMatchObject({ kind: 'graded', correct: true, gradedBy: 'math' });
    expect(
      gradeDeterministic(
        'open_answer',
        { modelAnswer: '…' },
        { kind: 'text', text: 'porque…', via: 'keyboard' },
      ),
    ).toMatchObject({ kind: 'llm' });
  });

  it('BE-GRD-03 wrong arithmetic stated in an LLM-graded answer is re-checked with mathjs', () => {
    expect(falseArithmetic(['3*4=12', '1/2+1/4=2/6', 'not math'])).toEqual(['1/2+1/4=2/6']);
    expect(combineLlmGrade({ correct: true, score: 0.9 }, null, ['1/2+1/4=2/6'])).toEqual({
      correct: false,
      score: 0.5,
    });
  });

  it('BE-GRD-01 true/false part is a rule grade, the justification goes to the LLM', () => {
    const g = gradeDeterministic(
      'true_false_justify',
      { trueFalse: true },
      { kind: 'choice', questionId: Q, optionIds: ['true'], justification: 'porque sí' },
    );
    expect(g).toMatchObject({ kind: 'llm', partial: { correct: true, score: 1 } });
  });
});

describe('turn input routing (§6.1)', () => {
  it('BE-TUT-05 a structured answer must target the pending question', () => {
    expect(() =>
      answeredQuestion({ kind: 'choice', questionId: Q, optionIds: ['a'] }, null),
    ).toThrowError(expect.objectContaining({ code: 'VALIDATION' }) as Error);
    expect(() =>
      answeredQuestion({ kind: 'fill', questionId: Q, blanks: ['x'] }, question('single_choice')),
    ).toThrowError(expect.objectContaining({ code: 'VALIDATION' }) as Error);
  });

  it('free text answers a typed-answer question, otherwise it is chat', () => {
    const text = { kind: 'text', text: '3/4', via: 'keyboard' } as const;
    expect(answeredQuestion(text, question('short_answer'))?.questionId).toBe(Q);
    expect(answeredQuestion(text, question('single_choice'))).toBeNull();
    expect(answeredQuestion({ kind: 'help', action: 'hint' }, question('short_answer'))).toBeNull();
  });
});

describe('safety outcome (§10)', () => {
  it('BE-SAF-02 self_harm ≥ medium triggers the protocol and notifies the guardian', () => {
    const o = safetyOutcome([
      { category: 'self_harm', severity: 'medium', excerpt: 'x' },
      { category: 'self_harm', severity: 'high', excerpt: 'x' },
      { category: 'off_topic', severity: 'high', excerpt: 'x' },
    ]);
    expect(o.protocol).toBe(true);
    expect(o.notifyGuardian).toBe(true);
    expect(o.alerts).toEqual([
      { category: 'self_harm', severity: 'high', excerpt: 'x', notifyGuardian: true },
    ]);
  });

  it('BE-SAF-02 interim: abuse gets the protocol and an admin-only alert, no guardian notification', () => {
    const o = safetyOutcome([{ category: 'abuse', severity: 'high', excerpt: 'x' }]);
    expect(o).toMatchObject({ protocol: true, notifyGuardian: false });
    expect(o.alerts).toEqual([
      { category: 'abuse', severity: 'high', excerpt: 'x', notifyGuardian: false },
    ]);
  });

  it('BE-SAF-02 interim: abuse with distress in one turn stores only the abuse alert, notifies no one', () => {
    const o = safetyOutcome([
      { category: 'abuse', severity: 'medium', excerpt: 'x' },
      { category: 'distress', severity: 'high', excerpt: 'x' },
      { category: 'personal_data', severity: 'low', excerpt: 'x' },
    ]);
    expect(o).toMatchObject({ protocol: true, notifyGuardian: false, adminOnly: true });
    expect(o.alerts).toEqual([
      { category: 'abuse', severity: 'medium', excerpt: 'x', notifyGuardian: false },
    ]);
  });

  it('BE-SAF-02 interim: a low abuse finding stores an admin-only alert and blocks guardian notes', () => {
    const o = safetyOutcome([{ category: 'abuse', severity: 'low', excerpt: 'x' }]);
    expect(o).toMatchObject({ protocol: false, notifyGuardian: false, adminOnly: true });
    expect(o.alerts).toEqual([
      { category: 'abuse', severity: 'low', excerpt: 'x', notifyGuardian: false },
    ]);
  });

  it('BE-SAF-02 interim: after an abuse alert in the session, distress notifies no guardian', () => {
    const o = safetyOutcome([{ category: 'distress', severity: 'high', excerpt: 'x' }], {
      sessionAdminOnly: true,
    });
    expect(o).toMatchObject({ protocol: true, notifyGuardian: false, adminOnly: true });
    expect(o.alerts).toEqual([
      { category: 'distress', severity: 'high', excerpt: 'x', notifyGuardian: false },
    ]);
  });

  it('BE-SAF-03 personal data: reminder and an alert row, no guardian alert; low distress is not the protocol', () => {
    const o = safetyOutcome([
      { category: 'personal_data', severity: 'low', excerpt: 'x' },
      { category: 'distress', severity: 'low', excerpt: 'x' },
    ]);
    expect(o).toMatchObject({ protocol: false, notifyGuardian: false, personalDataReminder: true });
    expect(o.alerts).toEqual([
      { category: 'personal_data', severity: 'low', excerpt: 'x', notifyGuardian: false },
    ]);
  });
});
