import type { Material } from '@tutoria/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { createElement, type ReactNode } from 'react';

import type { M1Result } from '@/api/m1';
import { ApiFailure } from '@/api/m1';
import type { M3Api } from '@/api/m3';
import { MOCK_IDS } from '@/api/mocks/m1';
import {
  MOCK_M3_IDS,
  mockConfirmResponse,
  mockMaterial,
  mockMaterialSummary,
} from '@/api/mocks/m3';
import { shouldRetry } from '@/api/query-client';

import {
  LIST_POLL_MS,
  MATERIAL_POLL_MS,
  POLL_LIMIT_MS,
  hasMaterialToReview,
  isTakingLong,
  listPollInterval,
  materialKeys,
  materialPollInterval,
  useConfirmMaterial,
  useMaterial,
} from './materials-api';

const CREATED = Date.parse('2026-12-10T15:00:00.000Z');

describe('M03-R08 polling rules', () => {
  it('polls one material every 3 s while it is uploaded or processing', () => {
    const now = CREATED + 10_000;
    expect(materialPollInterval(mockMaterial('uploaded'), now)).toBe(MATERIAL_POLL_MS);
    expect(materialPollInterval(mockMaterial('processing'), now)).toBe(MATERIAL_POLL_MS);
    expect(materialPollInterval(mockMaterial('needs_confirmation'), now)).toBe(false);
    expect(materialPollInterval(mockMaterial('failed'), now)).toBe(false);
    expect(materialPollInterval(undefined, now)).toBe(false);
  });

  it('stops after 5 minutes and reports that it is taking long', () => {
    const late = CREATED + POLL_LIMIT_MS;
    expect(materialPollInterval(mockMaterial('processing'), late)).toBe(false);
    expect(isTakingLong(mockMaterialSummary({ status: 'processing' }), late)).toBe(true);
    expect(isTakingLong(mockMaterialSummary({ status: 'processing' }), late - 1)).toBe(false);
    expect(isTakingLong(mockMaterialSummary({ status: 'ready' }), late)).toBe(false);
  });

  it('polls a list every 10 s while any item is processing', () => {
    const now = CREATED + 10_000;
    expect(listPollInterval([mockMaterialSummary()], now)).toBe(false);
    expect(
      listPollInterval([mockMaterialSummary(), mockMaterialSummary({ status: 'processing' })], now),
    ).toBe(LIST_POLL_MS);
    expect(
      listPollInterval([mockMaterialSummary({ status: 'processing' })], CREATED + POLL_LIMIT_MS),
    ).toBe(false);
    expect(listPollInterval(undefined, now)).toBe(false);
  });

  it('M03-R02 shows the tab dot when any student has a material to review', () => {
    expect(hasMaterialToReview([[mockMaterialSummary({ status: 'ready' })], undefined])).toBe(
      false,
    );
    expect(
      hasMaterialToReview([
        [mockMaterialSummary({ status: 'ready' })],
        [mockMaterialSummary({ status: 'needs_confirmation' })],
      ]),
    ).toBe(true);
  });

  it('keeps query keys to ids', () => {
    expect(materialKeys.topics(MOCK_IDS.student)).toEqual(['topics', MOCK_IDS.student, null]);
    expect(materialKeys.detail(MOCK_M3_IDS.material)).toEqual(['material', MOCK_M3_IDS.material]);
  });
});

describe('M03-R18 retries', () => {
  it('retries offline and server errors once more, nothing else', () => {
    expect(shouldRetry(0, new ApiFailure({ kind: 'offline' }))).toBe(true);
    expect(shouldRetry(1, new ApiFailure({ kind: 'unknown', status: 503, code: null }))).toBe(true);
    expect(shouldRetry(2, new ApiFailure({ kind: 'offline' }))).toBe(false);
    expect(shouldRetry(0, new ApiFailure({ kind: 'aiBudgetExceeded' }))).toBe(false);
    expect(shouldRetry(0, new ApiFailure({ kind: 'forbidden' }))).toBe(false);
    expect(shouldRetry(0, new Error('boom'))).toBe(false);
  });
});

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((client) => client.clear());
});

function setup(api: Partial<M3Api>) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { gcTime: Infinity },
    },
  });
  clients.push(client);
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children);
  return { client, wrapper, api: api as M3Api };
}

const okData = <T>(data: T): Promise<M1Result<T>> => Promise.resolve({ ok: true, data });

describe('M03-R08 useMaterial', () => {
  beforeEach(() => jest.useFakeTimers({ now: CREATED + 1_000 }));
  afterEach(() => jest.useRealTimers());

  it('refetches while processing and stops once the material needs confirmation', async () => {
    const answers: Material[] = [mockMaterial('processing'), mockMaterial('needs_confirmation')];
    const getMaterial = jest.fn(() =>
      okData(answers.shift() ?? mockMaterial('needs_confirmation')),
    );
    const { wrapper, api } = setup({ getMaterial });

    const { result } = await renderHook(
      () => useMaterial('guardian', MOCK_M3_IDS.material, { api }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.data?.status).toBe('processing'));
    expect(getMaterial).toHaveBeenCalledTimes(1);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(MATERIAL_POLL_MS);
    });
    await waitFor(() => expect(result.current.data?.status).toBe('needs_confirmation'));
    expect(getMaterial).toHaveBeenCalledTimes(2);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(MATERIAL_POLL_MS * 3);
    });
    expect(getMaterial).toHaveBeenCalledTimes(2);
  });

  it('surfaces an API error as an ApiFailure with its kind', async () => {
    const getMaterial = jest.fn(() =>
      Promise.resolve<M1Result<Material>>({ ok: false, error: { kind: 'notFound' } }),
    );
    const { wrapper, api } = setup({ getMaterial });
    const { result } = await renderHook(
      () => useMaterial('guardian', MOCK_M3_IDS.material, { api }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.error).toBeInstanceOf(ApiFailure));
    expect((result.current.error as ApiFailure).error).toEqual({ kind: 'notFound' });
  });
});

describe('M03-R08 useConfirmMaterial', () => {
  it('stores the confirmed material and refreshes the list and topics', async () => {
    const confirmMaterial = jest.fn(() => okData(mockConfirmResponse()));
    const { client, wrapper, api } = setup({ confirmMaterial });
    const invalidate = jest.spyOn(client, 'invalidateQueries');

    const { result } = await renderHook(() => useConfirmMaterial(MOCK_M3_IDS.material, { api }), {
      wrapper,
    });
    await act(async () => {
      await result.current.mutateAsync({
        body: { subjectId: MOCK_M3_IDS.math, topicId: MOCK_M3_IDS.topic, objectives: [] },
        idempotencyKey: 'confirm-key-0001',
      });
    });

    expect(confirmMaterial).toHaveBeenCalledWith(
      MOCK_M3_IDS.material,
      { subjectId: MOCK_M3_IDS.math, topicId: MOCK_M3_IDS.topic, objectives: [] },
      'confirm-key-0001',
    );
    expect(client.getQueryData(materialKeys.detail(MOCK_M3_IDS.material))).toMatchObject({
      status: 'ready',
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: materialKeys.list(MOCK_IDS.student) });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['topics', MOCK_IDS.student] });
  });
});
