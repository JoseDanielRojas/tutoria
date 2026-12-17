import type { SessionState } from '@tutoria/contracts';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';

import type { ApiClient, ApiResult } from '@/api/client';
import type { M1Result } from '@/api/m1';
import type { M3Api } from '@/api/m3';
import type { M5Api } from '@/api/m5';
import { mockSubjects, mockTopicDetail } from '@/api/mocks/m3';
import {
  correctAnswerTurnEvents,
  mockSessionState,
  questionTurnEvents,
  startTurnEvents,
  summaryTurnEvents,
  toSseText,
} from '@/api/mocks/m5';
import { SessionScreen } from '@/features/session/SessionScreen';
import { AvatarPlacementContext, isAvatarPlacement } from '@/features/session/spike-placement';

/**
 * SPIKE, development builds only (spec PR #74): the real session screen fed by the test mocks, so
 * the Rive Frankie can be seen in place. Each turn streams one event every 700 ms.
 */
const ok = <T,>(data: T): Promise<M1Result<T>> => Promise.resolve({ ok: true, data });

function slowStream(text: string) {
  const encoder = new TextEncoder();
  const parts = text.split('\n\n').filter(Boolean);
  const body = {
    getReader() {
      return {
        async read(): Promise<ReadableStreamReadResult<Uint8Array>> {
          const part = parts.shift();
          if (!part) return { done: true, value: undefined };
          await new Promise((r) => setTimeout(r, 700));
          return { done: false, value: encoder.encode(`${part}\n\n`) };
        },
        async cancel() {},
        releaseLock() {},
      };
    },
  } as unknown as ReadableStream<Uint8Array>;
  return body;
}

export default function SessionPreview() {
  const router = useRouter();
  const deps = useMemo(() => {
    const state: SessionState = mockSessionState();
    const turns = [startTurnEvents, questionTurnEvents, correctAnswerTurnEvents, summaryTurnEvents];
    const client: ApiClient = {
      request: async (): Promise<ApiResult> => ({
        ok: true,
        status: 200,
        data: null,
        stream: { body: slowStream(toSseText(turns.shift() ?? [])), headers: { get: () => null } },
      }),
    };
    const api = {
      getSession: () => ok(state),
      endSession: () => ok(state),
    } as unknown as M5Api;
    const topicApi = {
      getTopic: () => ok(mockTopicDetail({ grade: 4 })),
      listSubjects: () => ok({ subjects: mockSubjects }),
    } as unknown as M3Api;
    return { state, client, api, topicApi };
  }, []);

  const params = useLocalSearchParams<{ placement?: string }>();
  const placement = isAvatarPlacement(params.placement) ? params.placement : 'teacher';

  if (!__DEV__) return <Redirect href="/" />;

  const back = () => router.replace('/student/frankie-lab');
  return (
    <AvatarPlacementContext.Provider value={placement}>
      <SessionScreen
        sessionId={deps.state.session.id}
        api={deps.api}
        client={deps.client}
        topicApi={deps.topicApi}
        onPause={back}
        onBackToToday={back}
        onStartAssessment={back}
      />
    </AvatarPlacementContext.Provider>
  );
}
