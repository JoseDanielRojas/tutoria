import { TutorDirective } from '@tutoria/ai';
import {
  createSessionState,
  step,
  type PillarDirective,
  type SessionEngineState,
} from '@tutoria/engine';
import { describe, expect, it } from 'vitest';
import { toTutorDirective, type DirectiveContext } from './directive-adapter.ts';

const O1 = '0b000000-0000-0000-0000-000000000001';
const O2 = '0b000000-0000-0000-0000-000000000002';
const T = '70000000-0000-0000-0000-000000000001';
const at = (min: number) => new Date(Date.UTC(2026, 11, 1, 15, min)).toISOString();

const ctx: DirectiveContext = {
  objectiveTitles: new Map([
    [O1, 'Sumar fracciones'],
    [O2, 'Restar fracciones'],
  ]),
  topicTitle: 'Fracciones',
  lastObjectiveId: O2,
  grading: null,
  sessionStart: true,
  closing: false,
};

const fresh = (): SessionEngineState =>
  createSessionState({ topicId: T, objectiveIds: [O1, O2], startedAt: at(0), sessionMinutes: 30 });

describe('engine Directive → TutorDirective adapter', () => {
  it('BE-ENG-18 diagnose: question with the engine-allowed types; valid for packages/ai', () => {
    const r = step(fresh(), { type: 'start', at: at(1) });
    const a = toTutorDirective(r.directive, ctx);
    expect(a).not.toBeNull();
    expect(TutorDirective.safeParse(a?.directive).success).toBe(true);
    expect(a?.directive).toMatchObject({
      objectiveId: O1,
      objectiveTitle: 'Sumar fracciones',
      step: 'diagnose',
      produce: 'question',
      difficulty: 1,
      sessionStart: true,
    });
    expect(a?.question.allowedTypes).toEqual([
      'single_choice',
      'short_answer',
      'true_false_justify',
    ]);
    expect(a?.directive.notes.join('\n')).toContain('allowed question types');
  });

  it('BE-ENG-11 verify never allows closed yes/no formats and says so', () => {
    let r = step(fresh(), { type: 'start', at: at(1) });
    r = step(r.state, { type: 'answer', at: at(2), correct: true, score: 1 });
    const a = toTutorDirective(r.directive, ctx);
    expect(a?.directive.step).toBe('verify');
    expect(a?.question.allowedTypes).not.toContain('single_choice');
    expect(a?.question.allowedTypes).not.toContain('true_false_justify');
    expect(a?.question.difficulty).toBe(2); // BE-ENG-10 accelerated: one level harder
    expect(a?.directive.notes.join('\n')).toMatch(/never a yes\/no/);
  });

  it('BE-ENG-12 reexplain carries the engine approach; BE-ENG-13 hint never asks a question', () => {
    let r = step(fresh(), { type: 'start', at: at(1) });
    r = step(r.state, { type: 'answer', at: at(2), correct: false, score: 0 }); // explain
    r = step(r.state, { type: 'answer', at: at(3), correct: false, score: 0 }); // reexplain
    const re = toTutorDirective(r.directive, { ...ctx, sessionStart: false });
    expect(re?.directive).toMatchObject({
      step: 'reexplain',
      approach: 'analogy',
      produce: 'explanation',
    });
    const h = step(r.state, { type: 'help', at: at(4), action: 'hint' });
    const hint = toTutorDirective(h.directive, ctx);
    expect(hint?.directive).toMatchObject({ produce: 'hint', hintLevel: 1 });
    expect(hint?.question.allowedTypes).toEqual([]);
  });

  it('BE-ENG-16 frustration support becomes a note for the model', () => {
    const d = step(fresh(), { type: 'start', at: at(1) }).directive as PillarDirective;
    const a = toTutorDirective({ ...d, support: 'suggest_break' }, ctx);
    expect(a?.directive.notes.join('\n')).toMatch(/short break/);
  });

  it('BE-ENG-15 summary directive: produce summary, no question, assessment note', () => {
    const a = toTutorDirective(
      {
        kind: 'session_summary',
        reason: 'all_pillars_done',
        feedback: 'correct',
        assessmentReady: { topicId: T, unprepared: false },
      },
      { ...ctx, grading: { correct: true, score: 1 } },
    );
    expect(TutorDirective.safeParse(a?.directive).success).toBe(true);
    expect(a?.directive).toMatchObject({ step: 'summary', produce: 'summary', objectiveId: O2 });
    expect(a?.question.allowedTypes).toEqual([]);
    expect(a?.directive.notes.join('\n')).toMatch(/practice test/);
  });

  it('returns null for a completed session (no model call)', () => {
    expect(toTutorDirective({ kind: 'none', reason: 'session_completed' }, ctx)).toBeNull();
  });
});
