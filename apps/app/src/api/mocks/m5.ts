import type {
  SessionMessage,
  SessionPillar,
  SessionState,
  TutorEvent,
  UiQuestion,
} from '@tutoria/contracts';

import { MOCK_IDS } from './m1';
import { MOCK_M3_IDS } from './m3';

/**
 * M5 fixtures (M05-AC01): session states and recorded SSE turns as the tutor would stream them.
 * `m5.test.ts` parses each one with the #15 schemas, so a contract change breaks them there
 * first. Texts are invented school content; no personal data.
 */
export const MOCK_M5_IDS = {
  session: 'e3a0b8c2-7f5d-4a6e-9c1f-9e0f1a2b3c15',
  topic: MOCK_M3_IDS.topic,
  student: MOCK_IDS.student,
  objectives: [
    'f4b1c9d3-8a6e-4b7f-8d2a-0f1a2b3c4d16',
    '05c2dae4-9b7f-4c8a-9e3b-1a2b3c4d5e17',
    '16d3ebf5-0c8a-4d9b-8f4c-2b3c4d5e6f18',
  ],
  question: '27e4fc06-1d9b-4eac-9a5d-3c4d5e6f7a19',
  openQuestion: '38f50d17-2eac-4fbd-8b6e-4d5e6f7a8b20',
  turns: {
    start: '49061e28-3fbd-40ce-9c7f-5e6f7a8b9c21',
    question: '5a172f39-40ce-41df-8d80-6f7a8b9c0d22',
    answer: '6b28304a-51df-42e0-9e91-7a8b9c0d1e23',
    hint: '7c39415b-62e0-43f1-8fa2-8b9c0d1e2f24',
    summary: '8d4a526c-73f1-4402-90b3-9c0d1e2f3a25',
  },
  clientTurns: {
    start: '019b2a40-0000-7000-8000-000000000001',
    question: '019b2a40-0000-7000-8000-000000000002',
    answer: '019b2a40-0000-7000-8000-000000000003',
    hint: '019b2a40-0000-7000-8000-000000000004',
    summary: '019b2a40-0000-7000-8000-000000000005',
  },
  messages: [
    '9e5b637d-8402-4513-81c4-0d1e2f3a4b26',
    'af6c748e-9513-4624-92d5-1e2f3a4b5c27',
    'b07d859f-a624-4735-83e6-2f3a4b5c6d28',
  ],
} as const;

const AT = '2026-12-15T15:00:00.000Z';
const LATER = '2026-12-15T15:04:00.000Z';
const [OBJ_1, OBJ_2, OBJ_3] = MOCK_M5_IDS.objectives;

export function mockPillars(overrides: Partial<SessionPillar>[] = []): SessionPillar[] {
  const base: SessionPillar[] = [
    {
      objectiveId: OBJ_1,
      title: 'Qué es una fracción equivalente',
      position: 1,
      status: 'pending',
      step: 'diagnose',
    },
    {
      objectiveId: OBJ_2,
      title: 'Amplificar fracciones',
      position: 2,
      status: 'pending',
      step: 'diagnose',
    },
    {
      objectiveId: OBJ_3,
      title: 'Simplificar fracciones',
      position: 3,
      status: 'pending',
      step: 'diagnose',
    },
  ];
  return base.map((pillar, i) => ({ ...pillar, ...overrides[i] }));
}

/** A new session: no messages yet, so the app sends a `start` turn (M05-R01). */
export function mockSessionState(overrides: Partial<SessionState> = {}): SessionState {
  return {
    session: {
      id: MOCK_M5_IDS.session,
      studentId: MOCK_M5_IDS.student,
      topicId: MOCK_M5_IDS.topic,
      status: 'active',
      startedAt: AT,
      lastActivityAt: AT,
      endedAt: null,
    },
    pillars: mockPillars(),
    messages: [],
    pendingQuestion: null,
    ...overrides,
  };
}

export const mockChoiceQuestion: UiQuestion = {
  kind: 'question',
  questionId: MOCK_M5_IDS.question,
  type: 'single_choice',
  stem: '¿Cuál fracción es equivalente a 1/2?',
  options: [
    { id: 'a', text: '2/4' },
    { id: 'b', text: '1/3' },
    { id: 'c', text: '3/5' },
  ],
  difficulty: 1,
  allowPhoto: false,
  allowDictation: false,
};

export const mockOpenQuestion: UiQuestion = {
  kind: 'question',
  questionId: MOCK_M5_IDS.openQuestion,
  type: 'short_answer',
  stem: 'Escribe una fracción equivalente a 2/3.',
  difficulty: 2,
  allowPhoto: false,
  allowDictation: true,
};

/** Turn 1 (`start`): greeting, the first pillar opens and Frankie explains with a whiteboard. */
export const startTurnEvents: TutorEvent[] = [
  { event: 'turn.accepted', data: { turnId: MOCK_M5_IDS.turns.start, seq: 1 } },
  { event: 'pillar.updated', data: { objectiveId: OBJ_1, status: 'in_progress', step: 'explain' } },
  { event: 'message.delta', data: { text: '¡Hola! Hoy vemos fracciones equivalentes. ' } },
  { event: 'message.delta', data: { text: 'Son fracciones que valen lo mismo.' } },
  {
    event: 'ui.component',
    data: {
      kind: 'whiteboard',
      blocks: [
        { kind: 'formula', latex: '\\frac{1}{2} = \\frac{2}{4}' },
        { kind: 'steps', steps: ['Multiplica arriba por 2.', 'Multiplica abajo por 2.'] },
      ],
    },
  },
  { event: 'turn.completed', data: { turnId: MOCK_M5_IDS.turns.start, sessionStatus: 'active' } },
];

/** Turn 2 (free text): the pillar moves to verify and a choice question is left pending. */
export const questionTurnEvents: TutorEvent[] = [
  { event: 'turn.accepted', data: { turnId: MOCK_M5_IDS.turns.question, seq: 3 } },
  { event: 'pillar.updated', data: { objectiveId: OBJ_1, status: 'in_progress', step: 'verify' } },
  { event: 'message.delta', data: { text: 'Veamos si quedó claro.' } },
  { event: 'ui.component', data: mockChoiceQuestion },
  {
    event: 'turn.completed',
    data: {
      turnId: MOCK_M5_IDS.turns.question,
      sessionStatus: 'active',
      pendingQuestionId: MOCK_M5_IDS.question,
    },
  },
];

/** Turn 3 (answer): graded correct, the pillar is understood and the next one opens. */
export const correctAnswerTurnEvents: TutorEvent[] = [
  { event: 'turn.accepted', data: { turnId: MOCK_M5_IDS.turns.answer, seq: 5 } },
  {
    event: 'grading.result',
    data: {
      questionId: MOCK_M5_IDS.question,
      correct: true,
      score: 1,
      feedback: '2/4 es la mitad, igual que 1/2.',
    },
  },
  { event: 'pillar.updated', data: { objectiveId: OBJ_1, status: 'understood', step: 'done' } },
  { event: 'pillar.updated', data: { objectiveId: OBJ_2, status: 'in_progress', step: 'explain' } },
  { event: 'message.delta', data: { text: '¡Muy bien! Ahora vamos a amplificar.' } },
  { event: 'turn.completed', data: { turnId: MOCK_M5_IDS.turns.answer, sessionStatus: 'active' } },
];

/** A `hint` help turn while a question is pending: the question stays pending. */
export const hintTurnEvents: TutorEvent[] = [
  { event: 'turn.accepted', data: { turnId: MOCK_M5_IDS.turns.hint, seq: 5 } },
  {
    event: 'message.delta',
    data: { text: 'Pista: multiplica arriba y abajo por el mismo número.' },
  },
  {
    event: 'turn.completed',
    data: {
      turnId: MOCK_M5_IDS.turns.hint,
      sessionStatus: 'active',
      pendingQuestionId: MOCK_M5_IDS.question,
    },
  },
];

/** A wrong answer after several tries: «Casi» and a suggested break. */
export const breakTurnEvents: TutorEvent[] = [
  { event: 'turn.accepted', data: { turnId: MOCK_M5_IDS.turns.answer, seq: 5 } },
  {
    event: 'grading.result',
    data: {
      questionId: MOCK_M5_IDS.question,
      correct: false,
      score: 0,
      feedback: 'Fíjate en el número de abajo.',
    },
  },
  { event: 'message.delta', data: { text: 'Llevas un buen rato. ¿Descansamos?' } },
  { event: 'ui.component', data: { kind: 'suggest_break', reason: 'frustration' } },
  { event: 'turn.completed', data: { turnId: MOCK_M5_IDS.turns.answer, sessionStatus: 'active' } },
];

/** The safety protocol (BE-SAF-02): the protocol text plus a notice with the kind only. */
export const safetyTurnEvents: TutorEvent[] = [
  { event: 'turn.accepted', data: { turnId: MOCK_M5_IDS.turns.question, seq: 3 } },
  {
    event: 'message.delta',
    data: { text: 'Gracias por contármelo. Habla con un adulto de confianza.' },
  },
  { event: 'safety.notice', data: { kind: 'wellbeing' } },
  {
    event: 'turn.completed',
    data: { turnId: MOCK_M5_IDS.turns.question, sessionStatus: 'active' },
  },
];

/** The last turn: summary, assessment ready with pillars to reinforce, session completed. */
export const summaryTurnEvents: TutorEvent[] = [
  { event: 'turn.accepted', data: { turnId: MOCK_M5_IDS.turns.summary, seq: 9 } },
  {
    event: 'pillar.updated',
    data: { objectiveId: OBJ_3, status: 'needs_reinforcement', step: 'done' },
  },
  { event: 'message.delta', data: { text: '¡Terminamos la clase!' } },
  {
    event: 'ui.component',
    data: {
      kind: 'session_summary',
      ideas: ['Las equivalentes valen lo mismo.', 'Amplificar es multiplicar.'],
      achievement: 'Dominaste las fracciones equivalentes.',
      nextStep: 'Practicar simplificar.',
    },
  },
  {
    event: 'ui.component',
    data: { kind: 'assessment_ready', topicId: MOCK_M5_IDS.topic, unprepared: true },
  },
  {
    event: 'turn.completed',
    data: { turnId: MOCK_M5_IDS.turns.summary, sessionStatus: 'completed' },
  },
];

/** A turn that fails after some text: the AI provider is down, the app may retry. */
export const retryableErrorTurnEvents: TutorEvent[] = [
  { event: 'turn.accepted', data: { turnId: MOCK_M5_IDS.turns.question, seq: 3 } },
  { event: 'message.delta', data: { text: 'Veamos si' } },
  { event: 'error', data: { code: 'AI_UNAVAILABLE', retryable: true } },
];

/** The family's AI budget is used up: not retryable (sent before `turn.accepted`). */
export const budgetErrorTurnEvents: TutorEvent[] = [
  { event: 'error', data: { code: 'AI_BUDGET_EXCEEDED', retryable: false } },
];

/** A recorded turn as the SSE text the API sends (§6.2), for the stream and runner tests. */
export function toSseText(events: TutorEvent[]): string {
  return events
    .map(({ event, data }) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    .join('');
}

/**
 * A response body that yields `chunks` (encoded as UTF-8) and then ends, or throws when
 * `breaks` is set (a dropped connection). `cancelled` records whether the reader was cancelled.
 */
export function fakeByteStream(chunks: (string | Uint8Array)[], { breaks = false } = {}) {
  const encoder = new TextEncoder();
  const queue = chunks.map((c) => (typeof c === 'string' ? encoder.encode(c) : c));
  const state = { cancelled: false };
  const body = {
    getReader() {
      return {
        async read(): Promise<ReadableStreamReadResult<Uint8Array>> {
          const value = queue.shift();
          if (value) return { done: false, value };
          if (breaks) throw new TypeError('Network request failed');
          return { done: true, value: undefined };
        },
        async cancel() {
          state.cancelled = true;
        },
        releaseLock() {},
      };
    },
  } as unknown as ReadableStream<Uint8Array>;
  return { body, state };
}

function message(
  i: number,
  role: SessionMessage['role'],
  content: string,
  rest: Partial<SessionMessage> = {},
): SessionMessage {
  return {
    id: MOCK_M5_IDS.messages[i] ?? MOCK_M5_IDS.messages[0],
    seq: i + 1,
    role,
    content,
    input: null,
    uiComponents: [],
    createdAt: i === 0 ? AT : LATER,
    ...rest,
  };
}

/**
 * `GET /v1/sessions/:id` after turns 1-2 (M05-R18): the whiteboard and the pending question come
 * back inside the tutor messages' components.
 */
export function mockResumedSessionState(): SessionState {
  return mockSessionState({
    session: {
      ...mockSessionState().session,
      lastActivityAt: LATER,
    },
    pillars: mockPillars([{ status: 'in_progress', step: 'verify' }]),
    messages: [
      message(
        0,
        'tutor',
        '¡Hola! Hoy vemos fracciones equivalentes. Son fracciones que valen lo mismo.',
        {
          uiComponents: [
            {
              kind: 'whiteboard',
              blocks: [{ kind: 'formula', latex: '\\frac{1}{2} = \\frac{2}{4}' }],
            },
          ],
        },
      ),
      message(1, 'student', 'Ya entendí', {
        input: { kind: 'text', text: 'Ya entendí', via: 'keyboard' },
      }),
      message(2, 'tutor', 'Veamos si quedó claro.', { uiComponents: [mockChoiceQuestion] }),
    ],
    pendingQuestion: mockChoiceQuestion,
  });
}
