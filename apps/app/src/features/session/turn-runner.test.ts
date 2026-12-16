import { TurnRequest, type TurnInput } from '@tutoria/contracts';

import type { ApiClient, ApiRequest, ApiResult } from '@/api/client';
import {
  MOCK_M5_IDS,
  correctAnswerTurnEvents,
  fakeByteStream,
  mockSessionState,
  questionTurnEvents,
  retryableErrorTurnEvents,
  startTurnEvents,
  toSseText,
} from '@/api/mocks/m5';
import { createLogger, type LogSink } from '@/lib/logger';

import { sessionFromState, sessionReducer, type SessionView } from './session-reducer';
import { RETRY_DELAYS_MS, createTurnRunner } from './turn-runner';

const ID = '019b2a40-0000-7000-8000-0000000000aa';
const SECOND_ID = '019b2a40-0000-7000-8000-0000000000bb';
const choice: TurnInput = { kind: 'choice', questionId: MOCK_M5_IDS.question, optionIds: ['a'] };

type Reply = (request: ApiRequest) => ApiResult;

const streamed =
  (text: string, opts: { breaks?: boolean; headers?: Record<string, string> } = {}): Reply =>
  () => ({
    ok: true,
    status: 200,
    data: null,
    stream: {
      body: fakeByteStream([text], { breaks: opts.breaks }).body,
      headers: { get: (name: string) => opts.headers?.[name] ?? null },
    },
  });

const offline: Reply = () => ({ ok: false, error: { kind: 'offline' } });

/** The text of the first `n` events, then a dropped connection. */
const cutAfter = (n: number, events = correctAnswerTurnEvents) =>
  streamed(toSseText(events.slice(0, n)), { breaks: true });

function setup(replies: Reply[], view: SessionView = sessionFromState(mockSessionState())) {
  const requests: ApiRequest[] = [];
  const api: ApiClient = {
    request: jest.fn(async (request: ApiRequest) => {
      requests.push(request);
      const reply = replies.shift();
      if (!reply) throw new Error('no reply left');
      return reply(request);
    }),
  };
  const state = { view };
  const delays: number[] = [];
  const logged: Parameters<LogSink>[0][] = [];
  const ids = [ID, SECOND_ID];
  const runner = createTurnRunner({
    api,
    sessionId: MOCK_M5_IDS.session,
    dispatch: (action) => {
      state.view = sessionReducer(state.view, action);
    },
    newId: () => ids.shift() ?? 'no-id-left',
    sleep: async (ms) => {
      delays.push(ms);
    },
    log: createLogger((event) => logged.push(event)),
  });
  return { runner, requests, state, delays, logged };
}

/** A session waiting for the answer to the choice question. */
function atQuestion(): SessionView {
  let view = sessionFromState(mockSessionState());
  for (const [id, input, events] of [
    [MOCK_M5_IDS.clientTurns.start, { kind: 'start' }, startTurnEvents],
    [
      MOCK_M5_IDS.clientTurns.question,
      { kind: 'text', text: 'Sí', via: 'keyboard' },
      questionTurnEvents,
    ],
  ] as const) {
    view = sessionReducer(view, { type: 'send', clientTurnId: id, input });
    for (const event of events)
      view = sessionReducer(view, { type: 'event', clientTurnId: id, event });
  }
  return view;
}

describe('M05-R04 turn runner', () => {
  it('posts the turn as a TurnRequest stream and pipes its events into the reducer', async () => {
    const { runner, requests, state } = setup([streamed(toSseText(startTurnEvents))]);

    await expect(runner.send({ kind: 'start' })).resolves.toBe('completed');

    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      method: 'POST',
      path: `/v1/sessions/${MOCK_M5_IDS.session}/turns`,
      auth: 'student',
      stream: true,
    });
    expect(TurnRequest.parse(requests[0]?.body)).toEqual({
      clientTurnId: ID,
      input: { kind: 'start' },
    });
    expect(state.view.messages.at(-1)?.content).toContain('fracciones equivalentes');
    expect(state.view.pendingTurn).toBeNull();
  });

  it('M05-R22 drops an event outside the contract and logs its name only', async () => {
    const bad = 'event: message.delta\ndata: {"text":42,"secret":"Hola Sofi"}\n\n';
    const { runner, state, logged } = setup([streamed(bad + toSseText(startTurnEvents))]);

    await runner.send({ kind: 'start' });

    expect(logged).toContainEqual({
      name: 'session.event_dropped',
      data: { kind: 'message_delta' },
    });
    expect(JSON.stringify(logged)).not.toMatch(/Hola|fracciones/);
    expect(state.view.messages).toHaveLength(1);
  });

  it('M05-R11 does not start a second turn while one runs', async () => {
    const { runner, requests } = setup([streamed(toSseText(startTurnEvents))]);
    const first = runner.send({ kind: 'start' });
    await expect(runner.send({ kind: 'start' })).resolves.toBe('busy');
    await first;
    expect(requests).toHaveLength(1);
  });
});

describe('M05-AC02 dropped streams are retried with the same clientTurnId', () => {
  it('a stream cut after 3 events is replayed: one student bubble, one tutor message', async () => {
    const { runner, requests, state, delays, logged } = setup(
      [
        cutAfter(3),
        streamed(toSseText(correctAnswerTurnEvents), {
          headers: { 'Idempotent-Replayed': 'true' },
        }),
      ],
      atQuestion(),
    );

    await expect(runner.send(choice)).resolves.toBe('completed');

    const sentIds = requests.map((r) => (r.body as { clientTurnId: string }).clientTurnId);
    expect(sentIds).toEqual([ID, ID]);
    expect(delays).toEqual([RETRY_DELAYS_MS[0]]);
    expect(state.view.messages.filter((m) => m.key === ID)).toHaveLength(1);
    expect(state.view.messages.filter((m) => m.key === MOCK_M5_IDS.turns.answer)).toHaveLength(1);
    expect(state.view.messages.at(-1)?.content).toBe('¡Muy bien! Ahora vamos a amplificar.');
    expect(logged.map((e) => e.name)).toContain('session.turn_replayed');
    expect(logged).toContainEqual({
      name: 'session.turn',
      data: { kind: 'completed', tryCount: 2 },
    });
  });

  it('M05-R18 backs off 1, 2, 4, 8 and 16 s, then shows «Reintentar»', async () => {
    const { runner, requests, state, delays } = setup(
      Array.from({ length: 6 }, () => offline),
      atQuestion(),
    );

    await expect(runner.send(choice)).resolves.toBe('failed');

    expect(requests).toHaveLength(6);
    expect(delays).toEqual([...RETRY_DELAYS_MS]);
    expect(state.view.pendingTurn).toMatchObject({ clientTurnId: ID, status: 'failed' });
  });

  it('M05-R18 «Reintentar» sends the same clientTurnId again', async () => {
    const replies = [
      ...Array.from({ length: 6 }, () => offline),
      streamed(toSseText(correctAnswerTurnEvents)),
    ];
    const { runner, requests, state } = setup(replies, atQuestion());
    await runner.send(choice);

    await expect(runner.retry()).resolves.toBe('completed');

    expect((requests.at(-1)?.body as { clientTurnId: string }).clientTurnId).toBe(ID);
    expect(state.view.messages.filter((m) => m.key === ID)).toHaveLength(1);
    expect(state.view.pendingTurn).toBeNull();
  });

  it('a completed turn is not retried; the next send gets a new id', async () => {
    const { runner, requests } = setup(
      [streamed(toSseText(correctAnswerTurnEvents)), streamed(toSseText(startTurnEvents))],
      atQuestion(),
    );
    await runner.send(choice);
    await expect(runner.retry()).resolves.toBe('busy');
    await runner.send({ kind: 'text', text: 'Otra', via: 'keyboard' });
    expect((requests[1]?.body as { clientTurnId: string }).clientTurnId).toBe(SECOND_ID);
  });
});

describe('M05-R19 errors', () => {
  it('a retryable error event ends the attempt without automatic retries', async () => {
    const { runner, requests, state } = setup(
      [streamed(toSseText(retryableErrorTurnEvents))],
      atQuestion(),
    );
    await expect(runner.send(choice)).resolves.toBe('error');
    expect(requests).toHaveLength(1);
    expect(state.view.pendingTurn?.failure).toEqual({ code: 'AI_UNAVAILABLE', retryable: true });
  });

  it.each([
    ['aiBudgetExceeded', { code: 'AI_BUDGET_EXCEEDED', retryable: false }],
    ['rateLimited', { code: 'RATE_LIMITED', retryable: true }],
    ['deviceRevoked', { code: 'DEVICE_REVOKED', retryable: false }],
  ] as const)('an API refusal (%s) becomes the turn error', async (kind, failure) => {
    const error =
      kind === 'rateLimited' ? { kind, retryAfterSeconds: 3 } : ({ kind } as { kind: typeof kind });
    const { runner, requests, state } = setup(
      [() => ({ ok: false, error }) as ApiResult],
      atQuestion(),
    );
    await expect(runner.send(choice)).resolves.toBe('error');
    expect(requests).toHaveLength(1);
    expect(state.view.pendingTurn?.failure).toEqual(failure);
  });
});

describe('leaving the screen', () => {
  it('cancel stops the turn in flight: no retries and nothing more is dispatched', async () => {
    const { runner, requests, state, delays } = setup([offline, offline], atQuestion());
    const sent = runner.send(choice);
    const before = state.view;
    runner.cancel();
    await expect(sent).resolves.toBe('cancelled');
    expect(requests).toHaveLength(1);
    expect(delays).toEqual([]);
    expect(state.view).toBe(before);
  });

  it('a runner cancelled with nothing in flight still works (a remounted screen)', async () => {
    const { runner } = setup([streamed(toSseText(startTurnEvents))]);
    runner.cancel();
    await expect(runner.send({ kind: 'start' })).resolves.toBe('completed');
  });
});
