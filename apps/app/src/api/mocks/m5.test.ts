import { SessionState, TutorEvent } from '@tutoria/contracts';

import {
  breakTurnEvents,
  budgetErrorTurnEvents,
  correctAnswerTurnEvents,
  hintTurnEvents,
  mockResumedSessionState,
  mockSessionState,
  questionTurnEvents,
  retryableErrorTurnEvents,
  safetyTurnEvents,
  startTurnEvents,
  summaryTurnEvents,
} from './m5';

const STREAMS = {
  start: startTurnEvents,
  question: questionTurnEvents,
  correctAnswer: correctAnswerTurnEvents,
  hint: hintTurnEvents,
  break: breakTurnEvents,
  safety: safetyTurnEvents,
  summary: summaryTurnEvents,
  retryableError: retryableErrorTurnEvents,
  budgetError: budgetErrorTurnEvents,
};

describe('M05-AC01 M5 mocks match the contract (#15)', () => {
  it.each([
    ['new session', mockSessionState()],
    ['resumed session', mockResumedSessionState()],
  ])('SessionState: %s', (_name, state) => {
    expect(SessionState.safeParse(state).success).toBe(true);
  });

  it.each(Object.entries(STREAMS))('every event of the %s stream parses', (_name, events) => {
    for (const event of events) {
      expect(TutorEvent.safeParse(event).error).toBeUndefined();
    }
  });

  it.each(Object.entries(STREAMS))(
    'the %s stream keeps the §6.2 order: accepted first, completed or error last',
    (_name, events) => {
      const last = events[events.length - 1];
      expect(['turn.completed', 'error']).toContain(last?.event);
      if (events.length > 1) expect(events[0]?.event).toBe('turn.accepted');
      const ends = events.filter((e) => e.event === 'turn.completed' || e.event === 'error');
      expect(ends).toHaveLength(1);
    },
  );
});
