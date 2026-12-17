import type { SessionState } from '@tutoria/contracts';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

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
import {
  AvatarPlacementContext,
  isAvatarPlacement,
  type AvatarPlacement,
} from '@/features/session/spike-placement';

/**
 * SPIKE, development builds only (spec PR #74): the real session screen fed by the test mocks, so
 * the Rive Frankie can be seen in place. Each turn streams one event every 700 ms. A dev bar on top
 * switches Frankie's placement (open question 11) and restarts the class. Its strings are
 * hard-coded on purpose: it never ships.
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

function mockDeps() {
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
}

const OPTIONS: { value: AvatarPlacement; label: string }[] = [
  { value: 'chat', label: 'A · Conversación' },
  { value: 'board', label: 'B · Pizarra chico' },
  { value: 'teacher', label: 'C · Profe grande' },
];

export default function SessionPreview() {
  const router = useRouter();
  const params = useLocalSearchParams<{ placement?: string }>();
  const placement = isAvatarPlacement(params.placement) ? params.placement : 'teacher';
  const [run, setRun] = useState(0);
  // A new run is a new class: fresh mocks and a remounted screen.
  const deps = useMemo(() => mockDeps(), [run]);

  if (!__DEV__) return <Redirect href="/" />;

  const back = () => router.replace('/student/frankie-lab');
  return (
    <View className="flex-1 bg-ground">
      <View className="flex-row flex-wrap items-center gap-s2 border-b border-text-3/30 px-s4 py-s2">
        <Text className="font-sans text-caption font-bold text-text-3">
          PRUEBA · Lugar de Frankie:
        </Text>
        {OPTIONS.map((option) => {
          const active = option.value === placement;
          return (
            <Pressable
              key={option.value}
              onPress={() => router.setParams({ placement: option.value })}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              className={`rounded-full border px-s3 py-s1 ${
                active ? 'border-progress bg-progress/20' : 'border-text-3/40'
              }`}
            >
              <Text className={`font-sans text-caption ${active ? 'text-text' : 'text-text-2'}`}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => setRun((n) => n + 1)}
          accessibilityRole="button"
          className="rounded-full border border-text-3/40 px-s3 py-s1"
        >
          <Text className="font-sans text-caption text-text-2">↻ Reiniciar clase</Text>
        </Pressable>
      </View>
      <AvatarPlacementContext.Provider value={placement}>
        <SessionScreen
          key={run}
          sessionId={deps.state.session.id}
          api={deps.api}
          client={deps.client}
          topicApi={deps.topicApi}
          onPause={back}
          onBackToToday={back}
          onStartAssessment={back}
        />
      </AvatarPlacementContext.Provider>
    </View>
  );
}
