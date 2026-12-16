import type { CreateSessionRequest, SessionState } from '@tutoria/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useReducer, useRef } from 'react';

import { appClient, appM5 } from '@/api/app';
import type { ApiClient } from '@/api/client';
import { ApiFailure, dataOf } from '@/api/m1';
import type { M5Api } from '@/api/m5';
import type { ApiErrorKind } from '@/api/errors';

import {
  sessionFromState,
  sessionReducer,
  type SessionAction,
  type SessionView,
} from './session-reducer';
import { createTurnRunner, type TurnRunner, type TurnRunnerOptions } from './turn-runner';

/** Query key (design *Data flow*): ids only. */
export const sessionKey = (sessionId: string) => ['session', sessionId] as const;

export interface SessionApiOptions {
  api?: M5Api;
  client?: ApiClient;
  /** Tests pass a runner over recorded streams. */
  createRunner?: (options: TurnRunnerOptions) => TurnRunner;
}

export type SessionScreenState =
  | { status: 'loading' }
  | { status: 'error'; error: ApiErrorKind; retry: () => void }
  | {
      status: 'ready';
      view: SessionView;
      runner: TurnRunner;
      dispatch: (a: SessionAction) => void;
    };

type Local = SessionView | null;

function localReducer(view: Local, action: SessionAction): Local {
  if (action.type === 'hydrate') return sessionFromState(action.state);
  return view ? sessionReducer(view, action) : view;
}

/**
 * The session screen's state (M05-R01, M05-R18, M05-R23): `GET /v1/sessions/:id` once (or the
 * state `POST /v1/sessions` already put in the cache), then the reducer owns it. A new session
 * gets its `start` turn once. Leaving the screen cancels the turn in flight.
 */
export function useTutoringSession(
  sessionId: string,
  { api = appM5, client = appClient, createRunner = createTurnRunner }: SessionApiOptions = {},
): SessionScreenState {
  const query = useQuery({
    queryKey: sessionKey(sessionId),
    queryFn: () => dataOf(api.getSession(sessionId)),
    // The reducer owns the session once loaded; a refetch would clobber a turn in flight.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  const [view, dispatch] = useReducer(localReducer, null);

  const runner = useMemo(
    () => createRunner({ api: client, sessionId, dispatch }),
    [createRunner, client, sessionId],
  );
  // Leaving stops the turn in flight; the runner itself stays usable (Strict Mode remounts).
  useEffect(() => () => runner.cancel(), [runner]);

  const hydrated = useRef(false);
  useEffect(() => {
    if (!query.data || hydrated.current) return;
    hydrated.current = true;
    dispatch({ type: 'hydrate', state: query.data });
  }, [query.data]);

  // M05-R01: a session with no messages starts with a `start` turn, once.
  const started = useRef(false);
  useEffect(() => {
    if (!view || started.current) return;
    started.current = true;
    if (view.messages.length === 0 && view.session.status === 'active') {
      void runner.send({ kind: 'start' });
    }
  }, [view, runner]);

  if (view) return { status: 'ready', view, runner, dispatch };
  if (query.isError) {
    const error = query.error instanceof ApiFailure ? query.error.error.kind : 'unknown';
    return { status: 'error', error, retry: () => void query.refetch() };
  }
  return { status: 'loading' };
}

/**
 * Opens or resumes a topic's session (M05-R01) for «Empezar clase» (FE-STU-02) and «Continuar»
 * (FE-NAV-03): the returned state goes into the cache so the screen opens without a second load.
 */
export function useOpenSession({ api = appM5 }: Pick<SessionApiOptions, 'api'> = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateSessionRequest) => dataOf(api.createSession(body)),
    onSuccess: (state: SessionState) => {
      queryClient.setQueryData(sessionKey(state.session.id), state);
    },
  });
}
