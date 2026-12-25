// Pillar state machine for tutoring sessions (specs/backend.md §6.4, BE-ENG-10..18).
// Pure and deterministic: `step(state, event) -> { state, directive, effects }`. No I/O, no clock:
// every event carries its own timestamp. The API persists `state` in tutoring_sessions.engine_state,
// mirrors each pillar into session_pillars (see `toSessionPillarRow`) and executes `effects`.
import { clampDifficulty } from './enums.ts';
import type { Difficulty, PillarStatus, QuestionType, SchoolLevel } from './enums.ts';

/** Steps of one pillar. Stored in session_pillars.current_step (text). */
export type PillarStep =
  | 'diagnose'
  | 'explain'
  | 'verify'
  | 'reexplain'
  | 'guided_practice'
  | 'independent_practice'
  | 'done';

/** Alternative explanation approaches, in the order they are tried (BE-ENG-12). */
export type Approach = 'analogy' | 'visual' | 'smaller_steps' | 'simpler_example';
export const APPROACHES = [
  'analogy',
  'visual',
  'smaller_steps',
  'simpler_example',
] as const satisfies readonly Approach[];

export type HelpAction = 'didnt_understand' | 'hint' | 'another_example';

export interface PillarState {
  objectiveId: string;
  position: number;
  status: PillarStatus;
  step: PillarStep;
  /** Alternative approaches already used in this pillar (session_pillars.approaches_tried). */
  approachesTried: Approach[];
  /** 0..maxHintLevel (session_pillars.hint_level). Reset whenever the step changes. */
  hintLevel: number;
  /** Failed verifications (wrong answer or `didnt_understand`) in this pillar. */
  failures: number;
  /** Diagnose was answered correctly: verification is asked one difficulty level higher (BE-ENG-10). */
  accelerated: boolean;
  /** Consecutive wrong answers in guided practice. */
  practiceMisses: number;
  /**
   * Wrong answers in independent practice since the last approach change. Reaching
   * `maxPracticeMisses` counts as a failed verification, so alternating right and wrong
   * between guided and independent practice cannot keep a pillar open forever (BE-ENG-12).
   */
  independentMisses: number;
  /** ISO-8601 UTC. */
  understoodAt: string | null;
}

export type SessionCloseReason = 'all_pillars_done' | 'time_limit';

export interface SessionEngineState {
  version: 1;
  topicId: string;
  status: 'active' | 'completed';
  /** ISO-8601 UTC. */
  startedAt: string;
  /** Target length, from app_settings.tutor.sessionMinutes[level] (BE-ENG-17). */
  sessionMinutes: number;
  /** Current question difficulty for the session (1..3). */
  difficulty: Difficulty;
  pillars: PillarState[];
  currentObjectiveId: string | null;
  /** Consecutive wrong answers in the session (BE-ENG-16). */
  wrongStreak: number;
  /** Lengths of the last (max 3) free-text student messages. Lengths only, never content. */
  recentMessageLengths: number[];
  /** How many times frustration was detected in this session. */
  frustrationEpisodes: number;
  /** The session time target was exceeded: finish the current pillar, then close (BE-ENG-17). */
  closing: boolean;
  closeReason: SessionCloseReason | null;
}

export type EngineEvent =
  | { type: 'start'; at: string }
  | {
      type: 'answer';
      at: string;
      /** From the grader (section 7). */
      correct: boolean;
      /** 0..1 from the grader. */
      score: number;
      /** Length of a typed answer, if any; feeds frustration detection. */
      textLength?: number;
    }
  | { type: 'message'; at: string; length: number }
  | { type: 'help'; at: string; action: HelpAction };

export type QuestionPurpose = 'diagnose' | 'verify' | 'guided_practice' | 'independent_practice';

export interface QuestionRequest {
  purpose: QuestionPurpose;
  /** Question types the tutor may use for this purpose. */
  types: readonly QuestionType[];
  difficulty: Difficulty;
}

export type PillarAction =
  | 'diagnose'
  | 'explain'
  | 'reexplain'
  | 'verify'
  | 'guided_practice'
  | 'independent_practice'
  | 'retry'
  | 'hint'
  | 'another_example'
  | 'resume'
  | 'chat';

export type SupportOffer = 'different_activity' | 'suggest_break';

export interface PillarDirective {
  kind: 'pillar';
  objectiveId: string;
  step: PillarStep;
  action: PillarAction;
  /** Approach to use for a re-explanation; null otherwise. */
  approach: Approach | null;
  hintLevel: number;
  difficulty: Difficulty;
  /** The question to ask in this turn; null = keep the pending question (or none needed). */
  question: QuestionRequest | null;
  /** How to acknowledge the student's previous answer, if this turn followed one. */
  feedback: 'correct' | 'incorrect' | null;
  /** Frustration detected (BE-ENG-16). */
  support: SupportOffer | null;
}

export interface SessionSummaryDirective {
  kind: 'session_summary';
  reason: SessionCloseReason;
  feedback: 'correct' | 'incorrect' | null;
  /** BE-ENG-15: only when every pillar is understood or needs_reinforcement. */
  assessmentReady: { topicId: string; unprepared: boolean } | null;
}

export interface NoopDirective {
  kind: 'none';
  reason: 'session_completed';
}

export type Directive = PillarDirective | SessionSummaryDirective | NoopDirective;

/** Side effects the API must execute after persisting the new state. */
export type EngineEffect =
  | { type: 'pillar_updated'; objectiveId: string; status: PillarStatus; step: PillarStep }
  | { type: 'objective_seen'; objectiveId: string }
  | {
      type: 'mastery_evidence';
      objectiveId: string;
      source: 'session_check';
      result: number;
      difficulty: Difficulty;
    }
  | { type: 'mastery_needs_reinforcement'; objectiveId: string }
  | { type: 'schedule_review'; objectiveId: string }
  | { type: 'notify_guardian'; notificationType: 'pillar_to_reinforce'; objectiveId: string }
  | { type: 'frustration_detected'; trigger: 'wrong_streak' | 'short_messages' }
  | { type: 'session_completed'; reason: SessionCloseReason };

export interface StepResult {
  state: SessionEngineState;
  directive: Directive;
  effects: EngineEffect[];
}

export interface EngineConfig {
  /** app_settings.tutor.maxApproachesPerPillar */
  maxApproachesPerPillar: number;
  maxHintLevel: number;
  /** Wrong answers in a row that count as frustration. */
  frustrationWrongStreak: number;
  /** Short-message rule: messages must be shorter than this (characters). */
  frustrationShortMessageChars: number;
  /** Wrong guided-practice answers in a row, or independent-practice misses per approach, that count as a failed verification. */
  maxPracticeMisses: number;
  approachOrder: readonly Approach[];
}

export const DEFAULT_ENGINE_CONFIG: EngineConfig = {
  maxApproachesPerPillar: 3,
  maxHintLevel: 3,
  frustrationWrongStreak: 3,
  frustrationShortMessageChars: 15,
  maxPracticeMisses: 2,
  approachOrder: APPROACHES,
};

/** Default of app_settings.tutor.sessionMinutes. */
export const DEFAULT_SESSION_MINUTES: Readonly<Record<SchoolLevel, number>> = {
  primary: 15,
  secondary: 25,
  advanced: 30,
};

/** Question types allowed per purpose. Verification never uses closed yes/no formats (BE-ENG-11). */
export const QUESTION_TYPES_BY_PURPOSE: Readonly<Record<QuestionPurpose, readonly QuestionType[]>> =
  {
    diagnose: ['single_choice', 'short_answer', 'true_false_justify'],
    verify: ['open_answer', 'short_answer', 'math_procedure', 'photo_answer'],
    guided_practice: [
      'single_choice',
      'multiple_choice',
      'true_false_justify',
      'short_answer',
      'open_answer',
      'fill_blanks',
      'ordering',
      'matching',
      'math_procedure',
      'photo_answer',
    ],
    independent_practice: [
      'short_answer',
      'open_answer',
      'fill_blanks',
      'ordering',
      'matching',
      'math_procedure',
      'photo_answer',
    ],
  };

export interface CreateSessionStateInput {
  topicId: string;
  /** Objective ids in pillar order. */
  objectiveIds: readonly string[];
  /** ISO-8601 UTC. */
  startedAt: string;
  sessionMinutes: number;
  difficulty?: Difficulty;
}

export const createSessionState = (input: CreateSessionStateInput): SessionEngineState => ({
  version: 1,
  topicId: input.topicId,
  status: 'active',
  startedAt: input.startedAt,
  sessionMinutes: input.sessionMinutes,
  difficulty: input.difficulty ?? 1,
  pillars: input.objectiveIds.map((objectiveId, position) => ({
    objectiveId,
    position,
    status: 'pending',
    step: 'diagnose',
    approachesTried: [],
    hintLevel: 0,
    failures: 0,
    accelerated: false,
    practiceMisses: 0,
    independentMisses: 0,
    understoodAt: null,
  })),
  currentObjectiveId: null,
  wrongStreak: 0,
  recentMessageLengths: [],
  frustrationEpisodes: 0,
  closing: false,
  closeReason: null,
});

/** Row shape for session_pillars (snake_case columns, minus session_id/family_id). */
export interface SessionPillarRow {
  objective_id: string;
  position: number;
  status: PillarStatus;
  current_step: PillarStep;
  approaches_tried: Approach[];
  hint_level: number;
  understood_at: string | null;
}

export const toSessionPillarRow = (p: PillarState): SessionPillarRow => ({
  objective_id: p.objectiveId,
  position: p.position,
  status: p.status,
  current_step: p.step,
  approaches_tried: [...p.approachesTried],
  hint_level: p.hintLevel,
  understood_at: p.understoodAt,
});

const isTerminal = (status: PillarStatus): boolean =>
  status === 'understood' || status === 'needs_reinforcement' || status === 'skipped';

const cloneState = (s: SessionEngineState): SessionEngineState => ({
  ...s,
  pillars: s.pillars.map((p) => ({ ...p, approachesTried: [...p.approachesTried] })),
  recentMessageLengths: [...s.recentMessageLengths],
});

const STEP_PURPOSE: Readonly<Partial<Record<PillarStep, QuestionPurpose>>> = {
  diagnose: 'diagnose',
  explain: 'verify',
  verify: 'verify',
  reexplain: 'verify',
  guided_practice: 'guided_practice',
  independent_practice: 'independent_practice',
};

/* v8 ignore next 2 -- reexplain always has at least one approach tried */
const lastApproach = (p: PillarState): Approach | null => p.approachesTried.at(-1) ?? null;

const elapsedMinutes = (fromIso: string, toIso: string): number =>
  (Date.parse(toIso) - Date.parse(fromIso)) / 60_000;

/** Mutable working context for a single `step` call. */
class Turn {
  readonly effects: EngineEffect[] = [];
  feedback: 'correct' | 'incorrect' | null = null;
  support: SupportOffer | null = null;

  constructor(
    readonly s: SessionEngineState,
    readonly config: EngineConfig,
    readonly at: string,
  ) {}

  current(): PillarState | undefined {
    return this.s.pillars.find(
      (p) => p.objectiveId === this.s.currentObjectiveId && !isTerminal(p.status),
    );
  }

  questionFor(p: PillarState): QuestionRequest | null {
    const purpose = STEP_PURPOSE[p.step];
    /* v8 ignore next -- directives are never built for 'done' (terminal) pillars */
    if (!purpose) return null;
    const boost = purpose === 'verify' && p.accelerated ? 1 : 0;
    return {
      purpose,
      types: QUESTION_TYPES_BY_PURPOSE[purpose],
      difficulty: clampDifficulty(this.s.difficulty + boost),
    };
  }

  pillarDirective(p: PillarState, action: PillarAction, withQuestion: boolean): StepResult {
    return this.result({
      kind: 'pillar',
      objectiveId: p.objectiveId,
      step: p.step,
      action,
      approach: p.step === 'reexplain' ? lastApproach(p) : null,
      hintLevel: p.hintLevel,
      difficulty: this.s.difficulty,
      question: withQuestion ? this.questionFor(p) : null,
      feedback: this.feedback,
      support: this.support,
    });
  }

  result(directive: Directive): StepResult {
    return { state: this.s, directive, effects: this.effects };
  }

  moveTo(p: PillarState, stepName: PillarStep): void {
    p.step = stepName;
    p.hintLevel = 0;
    this.effects.push({
      type: 'pillar_updated',
      objectiveId: p.objectiveId,
      status: p.status,
      step: p.step,
    });
  }

  /** Start the next pending pillar, or close the session (BE-ENG-15, BE-ENG-17). */
  advance(): StepResult {
    const allTerminal = this.s.pillars.every((p) => isTerminal(p.status));
    if (allTerminal) return this.complete('all_pillars_done');
    if (this.s.closing) return this.complete('time_limit');
    const next = [...this.s.pillars]
      .filter((p) => p.status === 'pending')
      .sort((a, b) => a.position - b.position)[0];
    /* v8 ignore next -- unreachable: not all terminal and none in progress implies a pending pillar */
    if (!next) return this.complete('all_pillars_done');
    this.s.currentObjectiveId = next.objectiveId;
    next.status = 'in_progress';
    this.effects.push({ type: 'objective_seen', objectiveId: next.objectiveId });
    this.moveTo(next, 'diagnose');
    return this.pillarDirective(next, 'diagnose', true);
  }

  complete(reason: SessionCloseReason): StepResult {
    const allTerminal = this.s.pillars.every((p) => isTerminal(p.status));
    this.s.status = 'completed';
    this.s.closeReason = reason;
    this.s.currentObjectiveId = null;
    this.effects.push({ type: 'session_completed', reason });
    return this.result({
      kind: 'session_summary',
      reason,
      feedback: this.feedback,
      assessmentReady: allTerminal
        ? {
            topicId: this.s.topicId,
            unprepared: this.s.pillars.some((p) => p.status === 'needs_reinforcement'),
          }
        : null,
    });
  }

  /** Failed verification: next unused approach, or reinforcement after the limit (BE-ENG-12). */
  failVerification(p: PillarState): StepResult {
    p.failures += 1;
    p.practiceMisses = 0;
    p.independentMisses = 0;
    // BE-ENG-10: any failure ends the fast track; later questions use normal difficulty.
    p.accelerated = false;
    const unused = this.config.approachOrder.find((a) => !p.approachesTried.includes(a));
    if (p.failures >= this.config.maxApproachesPerPillar || unused === undefined) {
      p.status = 'needs_reinforcement';
      this.moveTo(p, 'done');
      this.effects.push(
        { type: 'mastery_needs_reinforcement', objectiveId: p.objectiveId },
        { type: 'schedule_review', objectiveId: p.objectiveId },
        {
          type: 'notify_guardian',
          notificationType: 'pillar_to_reinforce',
          objectiveId: p.objectiveId,
        },
      );
      return this.advance();
    }
    p.approachesTried.push(unused);
    this.moveTo(p, 'reexplain');
    return this.pillarDirective(p, 'reexplain', true);
  }

  /** BE-ENG-16: lower difficulty and offer support. Call after updating counters. */
  detectFrustration(): void {
    const l = this.s.recentMessageLengths;
    const max = this.config.frustrationShortMessageChars;
    const shortMessages =
      l.length >= 3 &&
      l.slice(-3).every((n) => n < max) &&
      l.at(-3)! > l.at(-2)! &&
      l.at(-2)! > l.at(-1)!;
    const wrongStreak = this.s.wrongStreak >= this.config.frustrationWrongStreak;
    if (!shortMessages && !wrongStreak) return;
    this.s.difficulty = clampDifficulty(this.s.difficulty - 1);
    this.s.frustrationEpisodes += 1;
    this.s.wrongStreak = 0;
    this.s.recentMessageLengths = [];
    this.support = this.s.frustrationEpisodes === 1 ? 'different_activity' : 'suggest_break';
    this.effects.push({
      type: 'frustration_detected',
      trigger: wrongStreak ? 'wrong_streak' : 'short_messages',
    });
  }

  recordMessageLength(length: number): void {
    this.s.recentMessageLengths = [...this.s.recentMessageLengths, length].slice(-3);
  }

  /**
   * BE-ENG-10: a failed accelerated verification means the shortcut did not hold. Go back to
   * the base explanation at normal difficulty; it is not a failure, since nothing was explained yet.
   */
  dropAcceleration(p: PillarState): StepResult {
    p.accelerated = false;
    this.moveTo(p, 'explain');
    return this.pillarDirective(p, 'explain', true);
  }

  onStart(): StepResult {
    const p = this.current();
    if (p) return this.pillarDirective(p, 'resume', true);
    return this.advance();
  }

  onAnswer(event: Extract<EngineEvent, { type: 'answer' }>): StepResult {
    this.s.wrongStreak = event.correct ? 0 : this.s.wrongStreak + 1;
    if (event.textLength !== undefined) this.recordMessageLength(event.textLength);
    this.detectFrustration();
    const p = this.current();
    if (!p) return this.onStart();
    this.feedback = event.correct ? 'correct' : 'incorrect';

    switch (p.step) {
      case 'diagnose':
        if (event.correct) {
          // BE-ENG-10: skip the explanation, verify with a harder check.
          p.accelerated = true;
          this.moveTo(p, 'verify');
          return this.pillarDirective(p, 'verify', true);
        }
        this.moveTo(p, 'explain');
        return this.pillarDirective(p, 'explain', true);
      case 'explain':
      case 'verify':
      case 'reexplain':
        if (event.correct) {
          this.moveTo(p, 'guided_practice');
          return this.pillarDirective(p, 'guided_practice', true);
        }
        if (p.step === 'verify' && p.accelerated) return this.dropAcceleration(p);
        return this.failVerification(p);
      case 'guided_practice':
        if (event.correct) {
          p.practiceMisses = 0;
          this.moveTo(p, 'independent_practice');
          return this.pillarDirective(p, 'independent_practice', true);
        }
        p.practiceMisses += 1;
        if (p.practiceMisses >= this.config.maxPracticeMisses) return this.failVerification(p);
        p.hintLevel = Math.min(this.config.maxHintLevel, p.hintLevel + 1);
        return this.pillarDirective(p, 'retry', true);
      case 'independent_practice':
        if (event.correct) {
          // BE-ENG-14
          p.status = 'understood';
          p.understoodAt = this.at;
          this.moveTo(p, 'done');
          this.effects.push({
            type: 'mastery_evidence',
            objectiveId: p.objectiveId,
            source: 'session_check',
            result: event.score,
            difficulty: this.s.difficulty,
          });
          return this.advance();
        }
        p.independentMisses += 1;
        if (p.independentMisses >= this.config.maxPracticeMisses) return this.failVerification(p);
        this.moveTo(p, 'guided_practice');
        return this.pillarDirective(p, 'guided_practice', true);
      /* v8 ignore next 2 -- 'done' pillars are terminal and never current */
      case 'done':
        return this.advance();
    }
  }

  onMessage(length: number): StepResult {
    this.recordMessageLength(length);
    this.detectFrustration();
    const p = this.current();
    if (!p) return this.onStart();
    return this.pillarDirective(p, 'chat', false);
  }

  onHelp(action: HelpAction): StepResult {
    const p = this.current();
    if (!p) return this.onStart();
    switch (action) {
      case 'didnt_understand':
        // BE-ENG-13: like a failed verification, without mastery evidence.
        if (p.step === 'diagnose') {
          this.moveTo(p, 'explain');
          return this.pillarDirective(p, 'explain', true);
        }
        if (p.step === 'verify' && p.accelerated) return this.dropAcceleration(p);
        return this.failVerification(p);
      case 'hint':
        p.hintLevel = Math.min(this.config.maxHintLevel, p.hintLevel + 1);
        return this.pillarDirective(p, 'hint', false);
      case 'another_example':
        return this.pillarDirective(p, 'another_example', false);
    }
  }
}

/**
 * BE-ENG-18: the tutor engine transition function. Pure: the input state is not mutated.
 */
export const step = (
  state: SessionEngineState,
  event: EngineEvent,
  config: EngineConfig = DEFAULT_ENGINE_CONFIG,
): StepResult => {
  if (state.status === 'completed') {
    return { state, directive: { kind: 'none', reason: 'session_completed' }, effects: [] };
  }
  const turn = new Turn(cloneState(state), config, event.at);
  // BE-ENG-17: once the target length is exceeded, finish the current pillar and close.
  if (elapsedMinutes(state.startedAt, event.at) >= state.sessionMinutes) turn.s.closing = true;
  switch (event.type) {
    case 'start':
      return turn.onStart();
    case 'answer':
      return turn.onAnswer(event);
    case 'message':
      return turn.onMessage(event.length);
    case 'help':
      return turn.onHelp(event.action);
  }
};
