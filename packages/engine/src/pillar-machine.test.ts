import { describe, expect, it } from 'vitest';

import {
  APPROACHES,
  DEFAULT_ENGINE_CONFIG,
  QUESTION_TYPES_BY_PURPOSE,
  createSessionState,
  step,
  toSessionPillarRow,
} from './pillar-machine.ts';
import type {
  Directive,
  EngineEvent,
  PillarDirective,
  SessionEngineState,
  StepResult,
} from './pillar-machine.ts';

const T0 = '2026-12-01T15:00:00.000Z';
const at = (minutes: number): string => new Date(Date.parse(T0) + minutes * 60_000).toISOString();

const newSession = (objectives = ['o1', 'o2'], sessionMinutes = 25): SessionEngineState =>
  createSessionState({ topicId: 't1', objectiveIds: objectives, startedAt: T0, sessionMinutes });

const right = (minute = 1, score = 1): EngineEvent => ({
  type: 'answer',
  at: at(minute),
  correct: true,
  score,
});
const wrong = (minute = 1): EngineEvent => ({
  type: 'answer',
  at: at(minute),
  correct: false,
  score: 0,
});

const pillarDirective = (d: Directive): PillarDirective => {
  if (d.kind !== 'pillar') throw new Error(`expected pillar directive, got ${d.kind}`);
  return d;
};

/** Run events in order and return every result. */
const run = (state: SessionEngineState, events: EngineEvent[]): StepResult[] => {
  const results: StepResult[] = [];
  let s = state;
  for (const e of events) {
    const r = step(s, e);
    results.push(r);
    s = r.state;
  }
  return results;
};
const last = (rs: StepResult[]): StepResult => {
  const r = rs.at(-1);
  if (!r) throw new Error('no results');
  return r;
};

const started = (objectives?: string[], sessionMinutes?: number): SessionEngineState =>
  step(newSession(objectives, sessionMinutes), { type: 'start', at: T0 }).state;

describe('BE-ENG-18 pillar state machine: start and resume', () => {
  it('BE-ENG-18 start enters the first pillar at diagnose with a diagnose question', () => {
    const r = step(newSession(), { type: 'start', at: T0 });
    const d = pillarDirective(r.directive);
    expect(d).toMatchObject({
      objectiveId: 'o1',
      step: 'diagnose',
      action: 'diagnose',
      approach: null,
    });
    expect(d.question).toEqual({
      purpose: 'diagnose',
      types: QUESTION_TYPES_BY_PURPOSE.diagnose,
      difficulty: 1,
    });
    expect(r.state.currentObjectiveId).toBe('o1');
    expect(r.state.pillars[0]?.status).toBe('in_progress');
    expect(r.effects).toEqual([
      { type: 'objective_seen', objectiveId: 'o1' },
      { type: 'pillar_updated', objectiveId: 'o1', status: 'in_progress', step: 'diagnose' },
    ]);
  });

  it('BE-ENG-18 start on an in-progress pillar resumes the same step (BE-TUT-03)', () => {
    const s = run(started(), [wrong()]);
    const r = step(last(s).state, { type: 'start', at: at(2) });
    expect(pillarDirective(r.directive)).toMatchObject({
      action: 'resume',
      step: 'explain',
      objectiveId: 'o1',
    });
    expect(r.effects).toEqual([]);
  });

  it('BE-ENG-18 is pure: the input state is never mutated', () => {
    const s = started();
    const snapshot = structuredClone(s);
    step(s, wrong());
    step(s, { type: 'help', at: at(1), action: 'hint' });
    expect(s).toEqual(snapshot);
  });

  it('BE-ENG-18 events before start (no current pillar) behave like start', () => {
    for (const e of [
      wrong(),
      { type: 'message', at: at(1), length: 20 } as const,
      { type: 'help', at: at(1), action: 'hint' } as const,
    ]) {
      const r = step(newSession(), e);
      expect(pillarDirective(r.directive)).toMatchObject({ action: 'diagnose', objectiveId: 'o1' });
    }
  });

  it('BE-ENG-18 a completed session ignores further events', () => {
    const s = { ...started(), status: 'completed' as const };
    const r = step(s, right());
    expect(r).toEqual({
      state: s,
      directive: { kind: 'none', reason: 'session_completed' },
      effects: [],
    });
  });

  it('BE-ENG-18 an empty pillar list completes immediately', () => {
    const r = step(newSession([]), { type: 'start', at: T0 });
    expect(r.directive).toEqual({
      kind: 'session_summary',
      reason: 'all_pillars_done',
      feedback: null,
      assessmentReady: { topicId: 't1', unprepared: false },
    });
  });

  it('BE-ENG-18 maps pillars to session_pillars rows', () => {
    const s = run(started(), [wrong(), wrong()]);
    const p = last(s).state.pillars[0];
    if (!p) throw new Error('missing pillar');
    expect(toSessionPillarRow(p)).toEqual({
      objective_id: 'o1',
      position: 0,
      status: 'in_progress',
      current_step: 'reexplain',
      approaches_tried: ['analogy'],
      hint_level: 0,
      understood_at: null,
    });
  });
});

describe('BE-ENG-10 diagnose', () => {
  it('BE-ENG-10 correct diagnose skips explanation and verifies one level harder', () => {
    const r = step(started(), right());
    const d = pillarDirective(r.directive);
    expect(d).toMatchObject({ step: 'verify', action: 'verify', feedback: 'correct' });
    expect(d.question).toMatchObject({ purpose: 'verify', difficulty: 2 });
    expect(r.state.pillars[0]?.accelerated).toBe(true);
  });

  it('BE-ENG-10 failed accelerated verification goes back to the base explanation, not a failure', () => {
    const r = last(run(started(), [right(), wrong(2)]));
    const d = pillarDirective(r.directive);
    expect(d).toMatchObject({ step: 'explain', action: 'explain', approach: null });
    expect(d.question).toMatchObject({ purpose: 'verify', difficulty: 1 });
    expect(r.state.pillars[0]).toMatchObject({ accelerated: false, failures: 0 });
    expect(r.state.pillars[0]?.approachesTried).toEqual([]);
  });

  it('BE-ENG-10 didnt_understand on an accelerated verification also goes to the base explanation', () => {
    const s = last(run(started(), [right()])).state;
    const r = step(s, { type: 'help', at: at(2), action: 'didnt_understand' });
    expect(pillarDirective(r.directive)).toMatchObject({ step: 'explain', approach: null });
    expect(r.state.pillars[0]).toMatchObject({ accelerated: false, failures: 0 });
  });

  it('BE-ENG-10 a failure later in an accelerated pillar also ends the fast track', () => {
    // diagnose right, verify right -> guided practice; two guided misses -> failed verification
    const r = last(run(started(), [right(), right(2), wrong(3), wrong(4)]));
    const d = pillarDirective(r.directive);
    expect(d).toMatchObject({ step: 'reexplain', approach: 'analogy' });
    expect(d.question).toMatchObject({ purpose: 'verify', difficulty: 1 });
    expect(r.state.pillars[0]).toMatchObject({ accelerated: false, failures: 1 });
  });

  it('BE-ENG-10 after dropping acceleration, a wrong answer counts as a normal failed verification', () => {
    const r = last(run(started(), [right(), wrong(2), wrong(3)]));
    expect(pillarDirective(r.directive)).toMatchObject({ step: 'reexplain', approach: 'analogy' });
    expect(r.state.pillars[0]).toMatchObject({ accelerated: false, failures: 1 });
  });

  it('BE-ENG-10 wrong diagnose goes to explain and asks a verification question', () => {
    const r = step(started(), wrong());
    const d = pillarDirective(r.directive);
    expect(d).toMatchObject({
      step: 'explain',
      action: 'explain',
      feedback: 'incorrect',
      approach: null,
    });
    expect(d.question).toMatchObject({ purpose: 'verify', difficulty: 1 });
  });
});

describe('BE-ENG-11 verify', () => {
  it('BE-ENG-11 verification questions are open or problem types, never closed yes/no formats', () => {
    const types = QUESTION_TYPES_BY_PURPOSE.verify;
    expect(types).not.toContain('single_choice');
    expect(types).not.toContain('multiple_choice');
    expect(types).not.toContain('true_false_justify');
    expect(types).toContain('open_answer');
  });

  it('BE-ENG-11 correct verification (from explain, verify or reexplain) moves to guided practice', () => {
    const fromExplain = run(started(), [wrong(), right()]);
    const fromVerify = run(started(), [right(), right()]);
    const fromReexplain = run(started(), [wrong(), wrong(), right()]);
    for (const r of [fromExplain, fromVerify, fromReexplain]) {
      const d = pillarDirective(last(r).directive);
      expect(d).toMatchObject({ step: 'guided_practice', action: 'guided_practice', hintLevel: 0 });
      expect(d.question?.purpose).toBe('guided_practice');
    }
  });
});

describe('BE-ENG-12 failed verification and approaches', () => {
  it('BE-ENG-12 each failure picks the next unused approach, never repeating', () => {
    const rs = run(started(), [wrong(), wrong(), wrong()]);
    expect(pillarDirective(rs[1]!.directive)).toMatchObject({
      step: 'reexplain',
      approach: 'analogy',
    });
    expect(pillarDirective(rs[2]!.directive)).toMatchObject({
      step: 'reexplain',
      approach: 'visual',
    });
    const p = rs[2]!.state.pillars[0]!;
    expect(new Set(p.approachesTried).size).toBe(p.approachesTried.length);
  });

  it('BE-ENG-12 after maxApproachesPerPillar failures the pillar needs reinforcement and the session moves on', () => {
    // diagnose wrong, then 3 failed verifications
    const r = last(run(started(), [wrong(), wrong(), wrong(), wrong()]));
    expect(r.state.pillars[0]).toMatchObject({
      status: 'needs_reinforcement',
      step: 'done',
      failures: 3,
    });
    expect(r.effects).toEqual(
      expect.arrayContaining([
        { type: 'mastery_needs_reinforcement', objectiveId: 'o1' },
        { type: 'schedule_review', objectiveId: 'o1' },
        { type: 'notify_guardian', notificationType: 'pillar_to_reinforce', objectiveId: 'o1' },
        { type: 'objective_seen', objectiveId: 'o2' },
      ]),
    );
    expect(pillarDirective(r.directive)).toMatchObject({ objectiveId: 'o2', action: 'diagnose' });
  });

  it('BE-ENG-12 reinforcement also triggers when every approach is used up', () => {
    const config = {
      ...DEFAULT_ENGINE_CONFIG,
      maxApproachesPerPillar: 10,
      approachOrder: ['visual'] as const,
    };
    let s = started(['o1']);
    s = step(s, wrong(), config).state; // explain
    s = step(s, wrong(), config).state; // reexplain visual
    const r = step(s, wrong(), config);
    expect(r.state.pillars[0]?.status).toBe('needs_reinforcement');
    expect(r.directive).toMatchObject({
      kind: 'session_summary',
      assessmentReady: { unprepared: true },
    });
  });

  it('BE-ENG-12 the approach list has four options', () => {
    expect(APPROACHES).toEqual(['analogy', 'visual', 'smaller_steps', 'simpler_example']);
  });
});

describe('BE-ENG-13 help buttons', () => {
  it('BE-ENG-13 didnt_understand in diagnose goes to explain without a failure', () => {
    const r = step(started(), { type: 'help', at: at(1), action: 'didnt_understand' });
    expect(pillarDirective(r.directive)).toMatchObject({ step: 'explain', feedback: null });
    expect(r.state.pillars[0]?.failures).toBe(0);
    expect(r.state.wrongStreak).toBe(0);
  });

  it('BE-ENG-13 didnt_understand after an explanation changes approach with no mastery effect', () => {
    const s = last(run(started(), [wrong()])).state;
    const r = step(s, { type: 'help', at: at(2), action: 'didnt_understand' });
    expect(pillarDirective(r.directive)).toMatchObject({ step: 'reexplain', approach: 'analogy' });
    expect(r.effects.some((e) => e.type === 'mastery_evidence')).toBe(false);
    expect(r.state.wrongStreak).toBe(1); // unchanged by the help button
  });

  it('BE-ENG-13 BE-ENG-12 three "No entendí" taps alert the guardian and the session continues', () => {
    // Decision (Jose, 2026-12-25): alert the guardian, but let the student keep going.
    const help = (minute: number): EngineEvent => ({
      type: 'help',
      at: at(minute),
      action: 'didnt_understand',
    });
    const rs = run(started(['o1', 'o2']), [wrong(), help(2), help(3), help(4)]);
    const r = last(rs);
    expect(r.effects).toContainEqual({
      type: 'notify_guardian',
      notificationType: 'pillar_to_reinforce',
      objectiveId: 'o1',
    });
    expect(r.effects.some((e) => e.type === 'mastery_evidence')).toBe(false);
    expect(r.state.pillars[0]?.status).toBe('needs_reinforcement');
    expect(r.state.closeReason).toBeNull();
    expect(pillarDirective(r.directive)).toMatchObject({ objectiveId: 'o2', step: 'diagnose' });
  });

  it('BE-ENG-13 hint increases hint_level up to 3 and keeps the pending question', () => {
    let s = started();
    const levels: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = step(s, { type: 'help', at: at(1), action: 'hint' });
      const d = pillarDirective(r.directive);
      expect(d).toMatchObject({ action: 'hint', question: null, step: 'diagnose' });
      levels.push(d.hintLevel);
      s = r.state;
    }
    expect(levels).toEqual([1, 2, 3, 3, 3]);
  });

  it('BE-ENG-13 hint level resets when the step changes', () => {
    let s = started();
    s = step(s, { type: 'help', at: at(1), action: 'hint' }).state;
    const r = step(s, wrong());
    expect(r.state.pillars[0]?.hintLevel).toBe(0);
  });

  it('BE-ENG-13 another_example stays in the current step', () => {
    const s = last(run(started(), [wrong()])).state;
    const r = step(s, { type: 'help', at: at(2), action: 'another_example' });
    expect(pillarDirective(r.directive)).toMatchObject({
      action: 'another_example',
      step: 'explain',
      question: null,
    });
    expect(r.effects).toEqual([]);
  });
});

describe('BE-ENG-14 practice and understood', () => {
  const toGuided = (): SessionEngineState => last(run(started(), [right(), right()])).state;

  it('BE-ENG-14 guided practice correct moves to independent practice', () => {
    const r = step(toGuided(), right());
    const d = pillarDirective(r.directive);
    expect(d).toMatchObject({ step: 'independent_practice', action: 'independent_practice' });
    expect(d.question?.types).not.toContain('single_choice');
  });

  it('BE-ENG-14 one wrong guided answer retries with a graded hint', () => {
    const r = step(toGuided(), wrong());
    expect(pillarDirective(r.directive)).toMatchObject({
      step: 'guided_practice',
      action: 'retry',
      hintLevel: 1,
    });
    expect(r.state.pillars[0]?.practiceMisses).toBe(1);
  });

  it('BE-ENG-14 repeated wrong guided answers count as a failed verification', () => {
    const rs = run(toGuided(), [wrong(), wrong()]);
    expect(pillarDirective(last(rs).directive)).toMatchObject({
      step: 'reexplain',
      approach: 'analogy',
    });
    expect(last(rs).state.pillars[0]?.practiceMisses).toBe(0);
  });

  it('BE-ENG-14 a correct guided answer resets practice misses', () => {
    const rs = run(toGuided(), [wrong(), right()]);
    expect(last(rs).state.pillars[0]?.practiceMisses).toBe(0);
  });

  it('BE-ENG-14 independent practice wrong goes back to guided practice', () => {
    const rs = run(toGuided(), [right(), wrong()]);
    expect(pillarDirective(last(rs).directive)).toMatchObject({
      step: 'guided_practice',
      action: 'guided_practice',
    });
  });

  it('BE-ENG-14 BE-ENG-12 repeated independent practice misses count as a failed verification', () => {
    // guided right -> independent wrong -> guided right -> independent wrong
    const rs = run(toGuided(), [right(), wrong(), right(), wrong()]);
    expect(rs[1]?.state.pillars[0]?.independentMisses).toBe(1);
    expect(pillarDirective(last(rs).directive)).toMatchObject({
      step: 'reexplain',
      approach: 'analogy',
    });
    expect(last(rs).state.pillars[0]).toMatchObject({ failures: 1, independentMisses: 0 });
  });

  it('BE-ENG-12 BE-ENG-17 alternating right and wrong in practice always ends the pillar and the session', () => {
    let s = started(['o1'], 25);
    let minute = 0;
    for (let i = 0; i < 200 && s.closeReason === null; i++) {
      minute += 1;
      const p = s.pillars.find((x) => x.objectiveId === s.currentObjectiveId);
      // Correct everywhere except independent practice, which is always wrong.
      s = step(s, p?.step === 'independent_practice' ? wrong(minute) : right(minute)).state;
    }
    expect(s.closeReason).not.toBeNull();
    expect(s.pillars[0]?.status).toBe('needs_reinforcement');
  });

  it('BE-ENG-14 independent practice correct marks the pillar understood and records session_check evidence', () => {
    const r = last(run(toGuided(), [right(), right(5, 0.9)]));
    expect(r.state.pillars[0]).toMatchObject({
      status: 'understood',
      step: 'done',
      understoodAt: at(5),
    });
    expect(r.effects).toEqual(
      expect.arrayContaining([
        { type: 'pillar_updated', objectiveId: 'o1', status: 'understood', step: 'done' },
        {
          type: 'mastery_evidence',
          objectiveId: 'o1',
          source: 'session_check',
          result: 0.9,
          difficulty: 1,
        },
      ]),
    );
    expect(pillarDirective(r.directive)).toMatchObject({
      objectiveId: 'o2',
      action: 'diagnose',
      feedback: 'correct',
    });
  });
});

describe('BE-ENG-15 session completion', () => {
  const master = [right(), right(), right(), right()];

  it('BE-ENG-15 all pillars understood emits session_summary and assessment_ready (prepared)', () => {
    const r = last(run(started(), [...master, ...master]));
    expect(r.directive).toEqual({
      kind: 'session_summary',
      reason: 'all_pillars_done',
      feedback: 'correct',
      assessmentReady: { topicId: 't1', unprepared: false },
    });
    expect(r.state).toMatchObject({
      status: 'completed',
      closeReason: 'all_pillars_done',
      currentObjectiveId: null,
    });
    expect(r.effects).toContainEqual({ type: 'session_completed', reason: 'all_pillars_done' });
  });

  it('BE-ENG-15 a pillar needing reinforcement makes the assessment "unprepared"', () => {
    const r = last(run(started(), [...master, wrong(), wrong(), wrong(), wrong()]));
    expect(r.directive).toMatchObject({
      kind: 'session_summary',
      assessmentReady: { unprepared: true },
    });
  });
});

describe('BE-ENG-16 frustration detection', () => {
  it('BE-ENG-16 three wrong answers in a row lower difficulty and offer a different activity', () => {
    const s = { ...started(), difficulty: 3 as const };
    const rs = run(s, [wrong(), wrong(), wrong()]);
    const r = last(rs);
    expect(r.state.difficulty).toBe(2);
    expect(pillarDirective(r.directive)).toMatchObject({
      support: 'different_activity',
      difficulty: 2,
    });
    expect(r.effects).toContainEqual({ type: 'frustration_detected', trigger: 'wrong_streak' });
    expect(r.state.wrongStreak).toBe(0);
    expect(pillarDirective(rs[1]!.directive).support).toBeNull();
  });

  it('BE-ENG-16 a correct answer resets the wrong streak', () => {
    const rs = run(started(), [wrong(), right(), wrong()]);
    expect(last(rs).state.wrongStreak).toBe(1);
  });

  it('BE-ENG-16 three shrinking short messages trigger; a second episode suggests a break', () => {
    const msg = (length: number): EngineEvent => ({ type: 'message', at: at(1), length });
    const rs = run(started(), [msg(12), msg(8), msg(3)]);
    const d = pillarDirective(last(rs).directive);
    expect(d).toMatchObject({
      action: 'chat',
      question: null,
      support: 'different_activity',
      difficulty: 1,
    });
    expect(last(rs).effects).toContainEqual({
      type: 'frustration_detected',
      trigger: 'short_messages',
    });
    const again = run(last(rs).state, [msg(10), msg(5), msg(2)]);
    expect(pillarDirective(last(again).directive).support).toBe('suggest_break');
  });

  it('BE-ENG-16 typed answer lengths count as messages', () => {
    const ans = (len: number): EngineEvent => ({
      type: 'answer',
      at: at(1),
      correct: true,
      score: 1,
      textLength: len,
    });
    const r = last(run(started(), [ans(14), ans(9), ans(4)]));
    expect(r.effects).toContainEqual({ type: 'frustration_detected', trigger: 'short_messages' });
  });

  it('BE-ENG-16 messages that are not shrinking or not short do not trigger', () => {
    const msg = (length: number): EngineEvent => ({ type: 'message', at: at(1), length });
    for (const seq of [
      [5, 8, 3],
      [12, 8, 8],
      [20, 10, 5],
      [10, 5],
    ]) {
      const r = last(run(started(), seq.map(msg)));
      expect(pillarDirective(r.directive).support).toBeNull();
    }
  });
});

describe('BE-ENG-17 session length', () => {
  it('BE-ENG-17 after the target length, the current pillar finishes and the session closes', () => {
    const s = started(['o1', 'o2', 'o3'], 15);
    const late = 20;
    const mid = step(s, right(late));
    expect(mid.state.closing).toBe(true);
    expect(pillarDirective(mid.directive).objectiveId).toBe('o1');
    const r = last(run(mid.state, [right(late), right(late), right(late)]));
    expect(r.directive).toEqual({
      kind: 'session_summary',
      reason: 'time_limit',
      feedback: 'correct',
      assessmentReady: null,
    });
    expect(r.state.pillars.map((p) => p.status)).toEqual(['understood', 'pending', 'pending']);
  });

  it('BE-ENG-17 the last pillar finishing on time still reports all_pillars_done', () => {
    const r = last(run(started(['o1'], 15), [right(20), right(20), right(20), right(20)]));
    expect(r.directive).toMatchObject({
      reason: 'all_pillars_done',
      assessmentReady: { unprepared: false },
    });
  });

  it('BE-ENG-17 before the target length the session does not close', () => {
    const r = step(started(['o1'], 15), right(14));
    expect(r.state.closing).toBe(false);
  });
});
