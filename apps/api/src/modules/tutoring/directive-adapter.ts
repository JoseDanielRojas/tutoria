// Adapter from the engine `Directive` (packages/engine, authoritative, BE-ENG-18) to the AI layer
// `TutorDirective` (packages/ai, what the prompt renders). The engine decides the step, approach,
// hint level, difficulty and which question types are allowed; this adapter only translates.
// Nothing here changes pillar state: the model produces wording and questions, never transitions.
import type { TutorDirective } from '@tutoria/ai';
import type {
  Difficulty,
  Directive,
  PillarAction,
  PillarDirective,
  QuestionType,
  SessionSummaryDirective,
} from '@tutoria/engine';

export interface DirectiveContext {
  /** Objective (pillar) titles by id. */
  objectiveTitles: ReadonlyMap<string, string>;
  topicTitle: string;
  /** Last objective of the topic, used to anchor a summary directive. */
  lastObjectiveId: string;
  /** Result of grading this turn's answer, if the input answered a question. */
  grading: { correct: boolean; score: number } | null;
  /** First tutor message of the session: greet and connect with the previous session. */
  sessionStart: boolean;
  /** The session time target was exceeded (BE-ENG-17). */
  closing: boolean;
}

/** What the API must enforce on the model's tool calls for this turn. */
export interface QuestionPolicy {
  /** Question types `ask_question` may use; empty = no question this turn. */
  allowedTypes: readonly QuestionType[];
  difficulty: Difficulty | null;
}

export interface AdaptedDirective {
  directive: TutorDirective;
  question: QuestionPolicy;
}

type Produce = TutorDirective['produce'];

const PRODUCE: Readonly<Record<PillarAction, Produce>> = {
  diagnose: 'question',
  explain: 'explanation',
  reexplain: 'explanation',
  verify: 'question',
  guided_practice: 'question',
  independent_practice: 'question',
  retry: 'question',
  hint: 'hint',
  another_example: 'example',
  resume: 'question',
  chat: 'explanation',
};

function pillarNotes(d: PillarDirective, ctx: DirectiveContext): string[] {
  const notes: string[] = [];
  if (d.question) {
    notes.push(
      `ask exactly one question with ask_question (purpose ${d.question.purpose}, difficulty ${d.question.difficulty}); allowed question types: ${d.question.types.join(', ')}`,
    );
    if (d.question.purpose === 'verify') {
      notes.push('the student must explain or solve something; never a yes/no comprehension check');
    }
  } else if (d.action === 'chat') {
    notes.push(
      'reply briefly to the student message and return to the current step; any pending question stays open, do not call ask_question',
    );
  } else {
    notes.push('do not call ask_question in this message; any pending question stays open');
  }
  switch (d.action) {
    case 'explain':
      notes.push('explain the objective, then check understanding with the question');
      break;
    case 'reexplain':
      notes.push(
        'the previous explanation did not work: explain again with the requested approach, without repeating it',
      );
      break;
    case 'retry':
      notes.push(
        `the answer was not right: give a hint of level ${d.hintLevel} (never the answer) and ask a similar question`,
      );
      break;
    case 'hint':
      notes.push(`give a hint of level ${d.hintLevel} for the pending question; never the answer`);
      break;
    case 'another_example':
      notes.push('give a new example for the current step');
      break;
    case 'resume':
      notes.push('the student came back: recap in one sentence where you were');
      break;
    default:
      break;
  }
  if (d.support === 'different_activity') {
    notes.push(
      'the student seems frustrated: difficulty was lowered; be encouraging and offer a different kind of activity',
    );
  } else if (d.support === 'suggest_break') {
    notes.push('the student seems frustrated: kindly suggest a short break');
  }
  if (ctx.closing)
    notes.push('the session time is up: finish this pillar, do not start new topics');
  return notes;
}

function fromPillar(d: PillarDirective, ctx: DirectiveContext): AdaptedDirective {
  const types = d.question?.types ?? [];
  const produce: Produce = d.action === 'resume' && !d.question ? 'explanation' : PRODUCE[d.action];
  return {
    directive: {
      objectiveId: d.objectiveId,
      objectiveTitle: ctx.objectiveTitles.get(d.objectiveId) ?? ctx.topicTitle,
      // `done` never reaches a pillar directive (terminal pillars are not current).
      step: d.step === 'done' ? 'independent_practice' : d.step,
      approach: d.approach,
      hintLevel: d.hintLevel,
      produce,
      questionType: types.length === 1 ? (types[0] ?? null) : null,
      difficulty: d.question?.difficulty ?? d.difficulty,
      grading: ctx.grading,
      sessionStart: ctx.sessionStart,
      notes: pillarNotes(d, ctx),
    },
    question: { allowedTypes: types, difficulty: d.question?.difficulty ?? null },
  };
}

function fromSummary(d: SessionSummaryDirective, ctx: DirectiveContext): AdaptedDirective {
  const notes = [
    'close the session: name one concrete achievement and the next step; do not call ask_question',
  ];
  if (d.reason === 'time_limit')
    notes.push('the session ended because the time target was reached');
  if (d.assessmentReady) {
    notes.push(
      d.assessmentReady.unprepared
        ? 'some pillars need reinforcement: encourage a review before the practice test'
        : 'every pillar was understood: invite the student to a practice test',
    );
  }
  return {
    directive: {
      objectiveId: ctx.lastObjectiveId,
      objectiveTitle: ctx.topicTitle,
      step: 'summary',
      approach: null,
      hintLevel: 0,
      produce: 'summary',
      questionType: null,
      difficulty: null,
      grading: ctx.grading,
      sessionStart: ctx.sessionStart,
      notes,
    },
    question: { allowedTypes: [], difficulty: null },
  };
}

/**
 * Translates an engine directive for the prompt. Returns null for `none` (completed session):
 * the API rejects turns on completed sessions before stepping the engine.
 */
export function toTutorDirective(d: Directive, ctx: DirectiveContext): AdaptedDirective | null {
  switch (d.kind) {
    case 'pillar':
      return fromPillar(d, ctx);
    case 'session_summary':
      return fromSummary(d, ctx);
    case 'none':
      return null;
  }
}
