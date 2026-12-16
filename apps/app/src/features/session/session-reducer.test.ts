import type { TurnInput, TutorEvent } from '@tutoria/contracts';

import {
  MOCK_M5_IDS,
  breakTurnEvents,
  budgetErrorTurnEvents,
  correctAnswerTurnEvents,
  hintTurnEvents,
  mockChoiceQuestion,
  mockResumedSessionState,
  mockSessionState,
  questionTurnEvents,
  retryableErrorTurnEvents,
  safetyTurnEvents,
  startTurnEvents,
  summaryTurnEvents,
} from '@/api/mocks/m5';

import {
  type SessionAction,
  type SessionView,
  isTurnInFlight,
  selectAvatar,
  sessionFromState,
  sessionReducer,
} from './session-reducer';

const ID = MOCK_M5_IDS.clientTurns;
const choice: TurnInput = { kind: 'choice', questionId: MOCK_M5_IDS.question, optionIds: ['a'] };
const text: TurnInput = { kind: 'text', text: 'Ya entendí', via: 'keyboard' };

function run(view: SessionView, actions: SessionAction[]): SessionView {
  return actions.reduce(sessionReducer, view);
}

function turn(clientTurnId: string, input: TurnInput, events: TutorEvent[]): SessionAction[] {
  return [
    { type: 'send', clientTurnId, input },
    ...events.map((event): SessionAction => ({ type: 'event', clientTurnId, event })),
  ];
}

/** A new session after the start turn and the question turn. */
function atQuestion(): SessionView {
  return run(sessionFromState(mockSessionState()), [
    ...turn(ID.start, { kind: 'start' }, startTurnEvents),
    ...turn(ID.question, text, questionTurnEvents),
  ]);
}

describe('M05-AC01 session reducer over recorded streams', () => {
  it('M05-R04 M05-R05 builds the tutor message, the whiteboard and the pillar from the start turn', () => {
    const view = run(
      sessionFromState(mockSessionState()),
      turn(ID.start, { kind: 'start' }, startTurnEvents),
    );

    expect(view.messages).toHaveLength(1);
    expect(view.messages[0]).toMatchObject({
      key: MOCK_M5_IDS.turns.start,
      role: 'tutor',
      content: '¡Hola! Hoy vemos fracciones equivalentes. Son fracciones que valen lo mismo.',
    });
    expect(view.messages[0]?.components.map((c) => c.kind)).toEqual(['whiteboard']);
    expect(view.board).toEqual({
      blocks: expect.arrayContaining([expect.objectContaining({ kind: 'formula' })]),
      open: true,
    });
    expect(view.pillars[0]).toMatchObject({ status: 'in_progress', step: 'explain' });
    expect(view.pendingTurn).toBeNull();
    expect(view.streaming).toBeNull();
  });

  it('M05-R04 appends message.delta text as it streams', () => {
    let view = run(sessionFromState(mockSessionState()), [
      { type: 'send', clientTurnId: ID.start, input: { kind: 'start' } },
    ]);
    const [accepted, pillar, first, second] = startTurnEvents;
    for (const event of [accepted, pillar, first]) {
      view = sessionReducer(view, { type: 'event', clientTurnId: ID.start, event: event! });
    }
    expect(view.streaming?.text).toBe('¡Hola! Hoy vemos fracciones equivalentes. ');
    view = sessionReducer(view, { type: 'event', clientTurnId: ID.start, event: second! });
    expect(view.streaming?.text).toBe(
      '¡Hola! Hoy vemos fracciones equivalentes. Son fracciones que valen lo mismo.',
    );
    expect(view.messages).toHaveLength(0);
  });

  it('sets the pending question from the turn that leaves it pending', () => {
    const view = atQuestion();
    expect(view.pendingQuestion).toEqual(mockChoiceQuestion);
    expect(view.pillars[0]?.step).toBe('verify');
  });

  it('M05-R11 shows the student bubble at once with its clientTurnId', () => {
    const view = run(atQuestion(), [{ type: 'send', clientTurnId: ID.answer, input: choice }]);
    expect(view.messages.at(-1)).toMatchObject({ key: ID.answer, role: 'student', input: choice });
    expect(view.pendingTurn).toMatchObject({ clientTurnId: ID.answer, status: 'sending' });
  });

  it('does not add a student bubble for the start turn', () => {
    const view = run(sessionFromState(mockSessionState()), [
      { type: 'send', clientTurnId: ID.start, input: { kind: 'start' } },
    ]);
    expect(view.messages).toHaveLength(0);
  });

  it('M05-R14 attaches the grading to the answer, updates the pillars and clears the question', () => {
    const view = run(atQuestion(), turn(ID.answer, choice, correctAnswerTurnEvents));
    const answer = view.messages.find((m) => m.key === ID.answer);
    expect(answer?.grading).toMatchObject({
      correct: true,
      feedback: '2/4 es la mitad, igual que 1/2.',
    });
    expect(view.pillars.map((p) => p.status)).toEqual(['understood', 'in_progress', 'pending']);
    expect(view.pendingQuestion).toBeNull();
  });

  it('keeps the question pending through a help turn', () => {
    const hint: TurnInput = { kind: 'help', action: 'hint' };
    const view = run(atQuestion(), turn(ID.hint, hint, hintTurnEvents));
    expect(view.pendingQuestion?.questionId).toBe(MOCK_M5_IDS.question);
    expect(view.messages.at(-1)?.content).toContain('Pista');
  });

  it('M05-R16 keeps the safety kind on the tutor message', () => {
    const view = run(
      sessionFromState(mockSessionState()),
      turn(ID.question, text, safetyTurnEvents),
    );
    expect(view.messages.at(-1)).toMatchObject({ role: 'tutor', safety: 'wellbeing' });
  });

  it('M05-R17 keeps the summary and assessment components and completes the session', () => {
    const view = run(atQuestion(), turn(ID.summary, text, summaryTurnEvents));
    expect(view.messages.at(-1)?.components.map((c) => c.kind)).toEqual([
      'session_summary',
      'assessment_ready',
    ]);
    expect(view.session.status).toBe('completed');
    expect(view.pillars[2]?.status).toBe('needs_reinforcement');
  });

  it('M05-R05 ignores events of another turn (a stale stream)', () => {
    const view = run(atQuestion(), [
      { type: 'send', clientTurnId: ID.answer, input: choice },
      { type: 'event', clientTurnId: ID.hint, event: correctAnswerTurnEvents[0]! },
    ]);
    expect(view.pendingTurn?.status).toBe('sending');
    expect(view.streaming).toBeNull();
  });

  it('M05-R11 does not start a second turn while one is in flight', () => {
    const before = run(atQuestion(), [{ type: 'send', clientTurnId: ID.answer, input: choice }]);
    const after = sessionReducer(before, { type: 'send', clientTurnId: ID.hint, input: text });
    expect(after).toBe(before);
    expect(isTurnInFlight(after)).toBe(true);
  });
});

describe('M05-AC02 reconnect and replays', () => {
  it('M05-R18 a replay after a drop gives one student bubble and one tutor message', () => {
    const [accepted, grading, understood] = correctAnswerTurnEvents;
    const cut = run(atQuestion(), [
      { type: 'send', clientTurnId: ID.answer, input: choice },
      ...[accepted!, grading!, understood!].map((event): SessionAction => ({
        type: 'event',
        clientTurnId: ID.answer,
        event,
      })),
      { type: 'stream_dropped', clientTurnId: ID.answer },
    ]);
    expect(cut.pendingTurn?.status).toBe('reconnecting');

    const replayed = run(
      cut,
      correctAnswerTurnEvents.map((event): SessionAction => ({
        type: 'event',
        clientTurnId: ID.answer,
        event,
      })),
    );
    expect(replayed.messages.filter((m) => m.key === ID.answer)).toHaveLength(1);
    const tutor = replayed.messages.filter((m) => m.key === MOCK_M5_IDS.turns.answer);
    expect(tutor).toHaveLength(1);
    expect(tutor[0]?.content).toBe('¡Muy bien! Ahora vamos a amplificar.');
  });

  it('M05-R18 a replay that restarts mid-text does not repeat the text', () => {
    const [accepted, pillar, first] = startTurnEvents;
    const view = run(sessionFromState(mockSessionState()), [
      { type: 'send', clientTurnId: ID.start, input: { kind: 'start' } },
      ...[accepted!, pillar!, first!].map((event): SessionAction => ({
        type: 'event',
        clientTurnId: ID.start,
        event,
      })),
      { type: 'stream_dropped', clientTurnId: ID.start },
      ...startTurnEvents.map((event): SessionAction => ({
        type: 'event',
        clientTurnId: ID.start,
        event,
      })),
    ]);
    expect(view.messages).toHaveLength(1);
    expect(view.messages[0]?.content).toBe(
      '¡Hola! Hoy vemos fracciones equivalentes. Son fracciones que valen lo mismo.',
    );
  });

  it('M05-R18 after the retries run out, «Reintentar» resends the same turn', () => {
    const failed = run(atQuestion(), [
      { type: 'send', clientTurnId: ID.answer, input: choice },
      { type: 'stream_dropped', clientTurnId: ID.answer },
      { type: 'stream_failed', clientTurnId: ID.answer },
    ]);
    expect(failed.pendingTurn).toMatchObject({
      status: 'failed',
      failure: { code: null, retryable: true },
    });
    expect(isTurnInFlight(failed)).toBe(false);

    const retried = sessionReducer(failed, { type: 'retry', clientTurnId: ID.answer });
    expect(retried.pendingTurn).toMatchObject({
      clientTurnId: ID.answer,
      status: 'sending',
      failure: null,
    });
    expect(retried.messages.filter((m) => m.key === ID.answer)).toHaveLength(1);
  });

  it('M05-R19 a retryable error drops the partial text and allows a retry', () => {
    const view = run(atQuestion(), turn(ID.answer, choice, retryableErrorTurnEvents));
    expect(view.pendingTurn?.failure).toEqual({ code: 'AI_UNAVAILABLE', retryable: true });
    expect(view.streaming).toBeNull();
    expect(
      sessionReducer(view, { type: 'retry', clientTurnId: ID.answer }).pendingTurn?.status,
    ).toBe('sending');
  });

  it('M05-R19 a non-retryable error cannot be retried', () => {
    const view = run(atQuestion(), turn(ID.answer, choice, budgetErrorTurnEvents));
    expect(view.pendingTurn?.failure).toEqual({ code: 'AI_BUDGET_EXCEEDED', retryable: false });
    expect(sessionReducer(view, { type: 'retry', clientTurnId: ID.answer })).toBe(view);
  });

  it('M05-R19 a failed turn does not block a new one', () => {
    const failed = run(atQuestion(), turn(ID.answer, choice, budgetErrorTurnEvents));
    const next = sessionReducer(failed, { type: 'send', clientTurnId: ID.hint, input: text });
    expect(next.pendingTurn).toMatchObject({ clientTurnId: ID.hint, status: 'sending' });
  });
});

describe('M05-R18 resume from GET /v1/sessions/:id', () => {
  it('rebuilds messages, pillars, the pending question and the latest board, closed', () => {
    const view = sessionFromState(mockResumedSessionState());
    expect(view.messages.map((m) => m.role)).toEqual(['tutor', 'student', 'tutor']);
    expect(view.pendingQuestion?.questionId).toBe(MOCK_M5_IDS.question);
    expect(view.board.blocks).toHaveLength(1);
    expect(view.board.open).toBe(false);
    expect(view.pendingTurn).toBeNull();
  });

  it('hydrate replaces the local state', () => {
    const view = run(atQuestion(), [
      { type: 'send', clientTurnId: ID.answer, input: choice },
      { type: 'hydrate', state: mockResumedSessionState() },
    ]);
    expect(view.pendingTurn).toBeNull();
    expect(view.messages).toHaveLength(3);
  });

  it('M05-R06 the student can hide and show the board', () => {
    const view = run(atQuestion(), [{ type: 'set_board_open', open: false }]);
    expect(view.board.open).toBe(false);
    expect(sessionReducer(view, { type: 'set_board_open', open: true }).board.open).toBe(true);
  });
});

describe('M05-R09 avatar state from events', () => {
  it('greets on the first turn, before and after it completes', () => {
    const start = sessionFromState(mockSessionState());
    expect(start.avatar).toBe('greeting');
    expect(run(start, turn(ID.start, { kind: 'start' }, startTurnEvents)).avatar).toBe('greeting');
  });

  it('thinks from send until the first delta, then explains in an explain step', () => {
    const afterStart = run(
      sessionFromState(mockSessionState()),
      turn(ID.start, { kind: 'start' }, startTurnEvents),
    );
    const sent = sessionReducer(afterStart, {
      type: 'send',
      clientTurnId: ID.question,
      input: text,
    });
    expect(sent.avatar).toBe('thinking');
    const accepted = sessionReducer(sent, {
      type: 'event',
      clientTurnId: ID.question,
      event: { event: 'turn.accepted', data: { turnId: MOCK_M5_IDS.turns.question, seq: 3 } },
    });
    expect(accepted.avatar).toBe('thinking');
    const delta = sessionReducer(accepted, {
      type: 'event',
      clientTurnId: ID.question,
      event: { event: 'message.delta', data: { text: 'Mira' } },
    });
    expect(delta.avatar).toBe('explaining');
  });

  it('celebrates a correct answer and a pillar understood', () => {
    expect(run(atQuestion(), turn(ID.answer, choice, correctAnswerTurnEvents)).avatar).toBe(
      'celebrating',
    );
  });

  it('gives a hint after a hint help turn', () => {
    const view = run(atQuestion(), turn(ID.hint, { kind: 'help', action: 'hint' }, hintTurnEvents));
    expect(view.avatar).toBe('hint');
  });

  it('rests on a suggested break', () => {
    expect(run(atQuestion(), turn(ID.answer, choice, breakTurnEvents)).avatar).toBe('resting');
  });

  it('shows the recoverable error on a retryable error only', () => {
    expect(run(atQuestion(), turn(ID.answer, choice, retryableErrorTurnEvents)).avatar).toBe(
      'error',
    );
    expect(run(atQuestion(), turn(ID.answer, choice, budgetErrorTurnEvents)).avatar).toBe(
      'listening',
    );
  });

  it('X01-AC08 is not rendered while a question is pending in the verify step', () => {
    expect(selectAvatar(atQuestion())).toBeNull();
    expect(selectAvatar(sessionFromState(mockResumedSessionState()))).toBeNull();
    const answered = run(atQuestion(), turn(ID.answer, choice, correctAnswerTurnEvents));
    expect(selectAvatar(answered)).toBe('celebrating');
  });
});
