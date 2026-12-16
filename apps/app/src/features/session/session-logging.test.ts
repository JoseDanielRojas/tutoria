import type { TutorEvent, TurnInput } from '@tutoria/contracts';

import type { ApiClient, ApiResult } from '@/api/client';
import {
  MOCK_M5_IDS,
  breakTurnEvents,
  budgetErrorTurnEvents,
  correctAnswerTurnEvents,
  fakeByteStream,
  hintTurnEvents,
  mockResumedSessionState,
  mockSessionState,
  questionTurnEvents,
  retryableErrorTurnEvents,
  safetyTurnEvents,
  startTurnEvents,
  summaryTurnEvents,
  toSseText,
} from '@/api/mocks/m5';
import { createLogger, type LogSink } from '@/lib/logger';
import { scrubBreadcrumb } from '@/lib/scrub';

import { sessionFromState, sessionReducer } from './session-reducer';
import { createTurnRunner } from './turn-runner';

/** Keys whose values are content: what the student or Frankie said, asked or wrote. */
const CONTENT_KEYS = new Set([
  'text',
  'stem',
  'feedback',
  'latex',
  'markdown',
  'source',
  'ideas',
  'achievement',
  'nextStep',
  'title',
  'content',
  'justification',
  'message',
]);

/** Every content string in a value, however deep. */
function contentOf(value: unknown, key = ''): string[] {
  if (typeof value === 'string') return CONTENT_KEYS.has(key) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((v) => contentOf(v, key));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => contentOf(v, k));
  }
  return [];
}

const STUDENT_TEXT = 'Me llamo Sofía y vivo en Heredia';
const JUSTIFICATION = 'Porque multipliqué por dos';

type Flow = { input: TurnInput; events: TutorEvent[]; drop?: boolean };

const FLOWS: Flow[] = [
  { input: { kind: 'start' }, events: startTurnEvents },
  { input: { kind: 'text', text: STUDENT_TEXT, via: 'keyboard' }, events: questionTurnEvents },
  {
    input: {
      kind: 'choice',
      questionId: MOCK_M5_IDS.question,
      optionIds: ['a'],
      justification: JUSTIFICATION,
    },
    events: correctAnswerTurnEvents,
  },
  { input: { kind: 'help', action: 'hint' }, events: hintTurnEvents },
  { input: { kind: 'text', text: STUDENT_TEXT, via: 'dictation' }, events: breakTurnEvents },
  { input: { kind: 'text', text: STUDENT_TEXT, via: 'keyboard' }, events: safetyTurnEvents },
  { input: { kind: 'help', action: 'another_example' }, events: summaryTurnEvents },
  {
    input: { kind: 'text', text: STUDENT_TEXT, via: 'keyboard' },
    events: retryableErrorTurnEvents,
  },
  { input: { kind: 'text', text: STUDENT_TEXT, via: 'keyboard' }, events: budgetErrorTurnEvents },
  // A connection that drops mid-turn, then replays: the retry path logs too.
  {
    input: { kind: 'text', text: STUDENT_TEXT, via: 'keyboard' },
    events: hintTurnEvents,
    drop: true,
  },
];

/** An event the contract rejects, carrying text: it is dropped and only its name is logged. */
const BAD_EVENT =
  'event: message.delta\ndata: {"text": 42, "extra": "Mi contraseña es gato123"}\n\n';

function reply(text: string, breaks = false): ApiResult {
  return {
    ok: true,
    status: 200,
    data: null,
    stream: { body: fakeByteStream([text], { breaks }).body, headers: { get: () => null } },
  };
}

describe('M05-AC11 no session content in logs or Sentry', () => {
  it('logs ids, names, kinds and counts only, across every recorded flow', async () => {
    const logged: Parameters<LogSink>[0][] = [];
    const log = createLogger((event) => logged.push(event));
    let view = sessionFromState(mockResumedSessionState());

    for (const flow of FLOWS) {
      const sse = toSseText(flow.events);
      const replies = flow.drop
        ? [reply(BAD_EVENT + toSseText(flow.events.slice(0, 2)), true), reply(sse)]
        : [reply(BAD_EVENT + sse)];
      const api: ApiClient = { request: jest.fn(async () => replies.shift() ?? reply(sse)) };
      const runner = createTurnRunner({
        api,
        sessionId: MOCK_M5_IDS.session,
        dispatch: (action) => {
          view = sessionReducer(view, action);
        },
        sleep: async () => undefined,
        log,
      });
      await runner.send(flow.input);
    }

    const forbidden = [
      ...FLOWS.flatMap((f) => contentOf(f.events)),
      ...contentOf(mockSessionState()),
      ...contentOf(mockResumedSessionState()),
      STUDENT_TEXT,
      JUSTIFICATION,
      'gato123',
      '2/4',
    ].filter((s) => s.length >= 3);
    expect(forbidden.length).toBeGreaterThan(20);
    // Sanity: the safety kind made it to the log, so the sink saw the session's events.
    expect(logged).toContainEqual({ name: 'safety.notice', data: { kind: 'wellbeing' } });
    // …and the paths that see raw text: a rejected event and a retried turn.
    expect(logged).toContainEqual({
      name: 'session.event_dropped',
      data: { kind: 'message_delta' },
    });
    expect(logged).toContainEqual({
      name: 'session.turn',
      data: { kind: 'completed', tryCount: 2 },
    });

    // What Sentry would get: each logger event as an app breadcrumb, scrubbed again.
    const crumbs = logged.map((e) =>
      scrubBreadcrumb({ category: 'app', message: e.name, data: e.data }),
    );
    for (const out of [JSON.stringify(logged), JSON.stringify(crumbs)]) {
      for (const text of forbidden) expect(out).not.toContain(text);
    }

    // Every field that survives is an id, a count, a status or a one-word kind.
    for (const event of logged) {
      for (const [key, value] of Object.entries(event.data ?? {})) {
        expect(key).toMatch(/^(kind|status|code|tryCount|\w*Id|\w*Count)$/);
        if (typeof value === 'string') expect(value).toMatch(/^[\w.-]{1,40}$/);
      }
    }
  });
});
