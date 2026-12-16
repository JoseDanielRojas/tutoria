import type { ErrorCode, TurnInput, TurnRequest } from '@tutoria/contracts';

import type { ApiClient } from '@/api/client';
import type { ApiError } from '@/api/errors';
import { logger, type Logger } from '@/lib/logger';
import { uuidv7 } from '@/lib/uuid-v7';

import type { SessionAction } from './session-reducer';
import { parseSse, readText, toTutorEvent } from './sse';

/**
 * Waits before each retry of a dropped stream (M05-R18): five retries, then «Reintentar».
 */
export const RETRY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 16_000] as const;

/**
 * How a turn ended:
 * - `completed`: `turn.completed` arrived;
 * - `error`: the API refused the turn or sent an `error` event (the reducer has the code);
 * - `failed`: the stream kept dropping, the screen shows «Reintentar»;
 * - `cancelled`: the screen closed;
 * - `busy`: a turn was already running, nothing was sent.
 */
export type TurnOutcome = 'completed' | 'error' | 'failed' | 'cancelled' | 'busy';

export interface TurnRunner {
  /** Sends a new turn with a fresh `clientTurnId` (M05-R11). */
  send(input: TurnInput): Promise<TurnOutcome>;
  /** «Reintentar»: the failed turn again, same `clientTurnId` (M05-R18, M05-R19). */
  retry(): Promise<TurnOutcome>;
  /** The screen is closing: stops the turn in flight; it dispatches nothing more. */
  cancel(): void;
}

export interface TurnRunnerOptions {
  api: ApiClient;
  sessionId: string;
  dispatch: (action: SessionAction) => void;
  newId?: () => string;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  log?: Logger;
}

type Attempt = 'completed' | 'error' | 'dropped' | 'cancelled';

type Emit = (action: SessionAction) => void;

interface Turn {
  clientTurnId: string;
  input: TurnInput;
}

/**
 * Owns the turn in flight (M05-R04, M05-R18, M05-R19): posts it, pipes the parsed SSE events into
 * the reducer, and when the stream drops before `turn.completed` posts the same turn again, with
 * the same `clientTurnId`, so the server replays it instead of running it twice (BE-TUT-02).
 * Logs event names, outcomes and counts only, never the turn's text (M05-R22).
 */
export function createTurnRunner({
  api,
  sessionId,
  dispatch,
  newId = () => uuidv7(),
  sleep = wait,
  log = logger,
}: TurnRunnerOptions): TurnRunner {
  /** The turn in flight; `cancel()` aborts it. Each turn gets its own controller. */
  let inFlight: AbortController | null = null;
  let last: Turn | null = null;

  async function attempt(turn: Turn, signal: AbortSignal, emit: Emit): Promise<Attempt> {
    const body: TurnRequest = { clientTurnId: turn.clientTurnId, input: turn.input };
    const result = await api.request({
      method: 'POST',
      path: `/v1/sessions/${sessionId}/turns`,
      auth: 'student',
      body,
      stream: true,
      signal,
    });
    if (signal.aborted) return 'cancelled';
    if (!result.ok) {
      if (result.error.kind === 'offline') return 'dropped';
      emit({
        type: 'event',
        clientTurnId: turn.clientTurnId,
        event: { event: 'error', data: turnError(result.error) },
      });
      return 'error';
    }
    const stream = result.stream?.body;
    if (!stream) return 'dropped';
    if (result.stream?.headers.get('Idempotent-Replayed') === 'true') {
      log.event('session.turn_replayed');
    }
    try {
      for await (const message of parseSse(readText(stream))) {
        if (signal.aborted) return 'cancelled';
        const event = toTutorEvent(message);
        if (!event) {
          // The name only (the scrubber keeps a one-word kind): the data may hold the tutor's text.
          log.event('session.event_dropped', { kind: message.event.replace(/\./g, '_') });
          continue;
        }
        emit({ type: 'event', clientTurnId: turn.clientTurnId, event });
        // M05-R16, M05-AC08: the kind only, never the tutor's text or the student's message.
        if (event.event === 'safety.notice') log.event('safety.notice', { kind: event.data.kind });
        if (event.event === 'turn.completed') return 'completed';
        if (event.event === 'error') return 'error';
      }
    } catch {
      // A broken connection while reading: same as a stream that ended early.
    }
    return signal.aborted ? 'cancelled' : 'dropped';
  }

  async function run(turn: Turn, first: SessionAction): Promise<TurnOutcome> {
    const controller = new AbortController();
    const { signal } = controller;
    inFlight = controller;
    const emit: Emit = (action) => {
      if (!signal.aborted) dispatch(action);
    };
    emit(first);
    try {
      for (let tries = 1; ; tries += 1) {
        const outcome = await attempt(turn, signal, emit);
        if (outcome !== 'dropped') {
          // A completed turn is never retried; a failed one keeps its id for «Reintentar».
          if (outcome === 'completed') last = null;
          log.event('session.turn', { kind: outcome, tryCount: tries });
          return outcome;
        }
        const delay = RETRY_DELAYS_MS[tries - 1];
        if (delay === undefined) {
          emit({ type: 'stream_failed', clientTurnId: turn.clientTurnId });
          log.event('session.turn', { kind: 'failed', tryCount: tries });
          return 'failed';
        }
        emit({ type: 'stream_dropped', clientTurnId: turn.clientTurnId });
        await sleep(delay, signal);
        if (signal.aborted) return 'cancelled';
      }
    } finally {
      if (inFlight === controller) inFlight = null;
    }
  }

  return {
    send(input) {
      if (inFlight) return Promise.resolve('busy');
      last = { clientTurnId: newId(), input };
      return run(last, { type: 'send', clientTurnId: last.clientTurnId, input });
    },
    retry() {
      if (inFlight || !last) return Promise.resolve('busy');
      return run(last, { type: 'retry', clientTurnId: last.clientTurnId });
    },
    cancel() {
      inFlight?.abort();
      inFlight = null;
    },
  };
}

/** An API refusal before the stream, as the `error` event the reducer already handles. */
function turnError(error: ApiError): { code: ErrorCode; retryable: boolean } {
  switch (error.kind) {
    case 'aiBudgetExceeded':
      return { code: 'AI_BUDGET_EXCEEDED', retryable: false };
    case 'aiUnavailable':
      return { code: 'AI_UNAVAILABLE', retryable: true };
    case 'rateLimited':
      return { code: 'RATE_LIMITED', retryable: true };
    case 'unauthorized':
      return { code: 'UNAUTHORIZED', retryable: false };
    case 'deviceRevoked':
      return { code: 'DEVICE_REVOKED', retryable: false };
    case 'consentRequired':
      return { code: 'CONSENT_REQUIRED', retryable: false };
    case 'notFound':
      return { code: 'NOT_FOUND', retryable: false };
    case 'forbidden':
      return { code: 'FORBIDDEN', retryable: false };
    case 'validation':
      return { code: 'VALIDATION', retryable: false };
    case 'conflict':
      return { code: 'CONFLICT', retryable: false };
    default:
      return { code: 'INTERNAL', retryable: true };
  }
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done);
  });
}
