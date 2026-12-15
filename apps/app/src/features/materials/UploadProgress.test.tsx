import type { Material } from '@tutoria/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import type { M1Result } from '@/api/m1';
import type { M3Api } from '@/api/m3';
import { mockStudent } from '@/api/mocks/m1';
import { mockMaterial } from '@/api/mocks/m3';
import { renderWithProviders } from '@/test/render';
import { expectNamedControls } from '@/test/a11y';

import { MATERIAL_POLL_MS } from './materials-api';
import { progressView } from './upload-progress';
import type { UploadJob, UploadQueue, UploadState } from './upload-queue';
import { UploadProgress } from './UploadProgress';

const NOW = Date.parse('2026-12-10T15:02:00.000Z');
const ok = <T,>(data: T): Promise<M1Result<T>> => Promise.resolve({ ok: true, data });

/** A queue frozen in `state`; `set` moves it like the real one would. */
function fakeQueue(initial: UploadState) {
  let state = initial;
  const listeners = new Set<(s: UploadState) => void>();
  const queue: jest.Mocked<UploadQueue> = {
    start: jest.fn((_job: UploadJob) => true),
    retry: jest.fn(() => true),
    discard: jest.fn(async () => undefined),
    getState: jest.fn(() => state),
    subscribe: jest.fn((listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
  };
  const set = (next: UploadState) => {
    state = next;
    listeners.forEach((listener) => listener(next));
  };
  return { queue, set };
}

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((client) => client.clear());
});

async function renderProgress(state: UploadState, statuses: Material[] = []) {
  const { queue, set } = fakeQueue(state);
  const getMaterial = jest.fn(() => {
    const next = statuses.length > 1 ? statuses.shift()! : statuses[0]!;
    return ok(next);
  });
  const handlers = {
    onGoToMaterial: jest.fn(),
    onConsents: jest.fn(),
    onReview: jest.fn(),
    confirm: jest.fn(async () => true),
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  await renderWithProviders(
    <QueryClientProvider client={client}>
      <UploadProgress
        queue={queue}
        now={() => NOW}
        m1={{ listStudents: jest.fn(() => ok({ students: [mockStudent()] })) } as never}
        api={{ getMaterial } as unknown as M3Api}
        {...handlers}
      />
    </QueryClientProvider>,
  );
  return { queue, set, getMaterial, ...handlers };
}

const processing = (overrides: Partial<Material> = {}) =>
  mockMaterial('processing', { createdAt: '2026-12-10T15:01:30.000Z', ...overrides });

describe('M03-R07 uploading', () => {
  it('M03-R07 shows the page being uploaded and the overall progress', async () => {
    const screenState = await renderProgress({
      phase: 'uploading',
      current: 2,
      total: 3,
      progress: 0.42,
    });
    expect(screen.getByRole('header', { name: 'Subiendo página 2 de 3' })).toBeOnTheScreen();
    // M03-AC11: every control here has a name for screen readers.
    expectNamedControls();
    expect(screen.getByRole('progressbar', { name: 'Subida, 42 por ciento' })).toHaveProp(
      'accessibilityValue',
      { min: 0, max: 100, now: 42 },
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Ir a Material' }));
    expect(screenState.onGoToMaterial).toHaveBeenCalled();
    expect(screenState.queue.discard).not.toHaveBeenCalled();
  });

  it('M03-AC08 keeps the pages when the network drops and resumes on "Reintentar"', async () => {
    const { queue } = await renderProgress({
      phase: 'paused',
      reason: 'offline',
      uploaded: 1,
      total: 3,
    });
    expect(screen.getByRole('header', { name: 'Sin conexión' })).toBeOnTheScreen();
    expect(screen.getByText(/Las páginas se guardan en este aparato/)).toBeOnTheScreen();
    expect(screen.getByText('Se subió 1 de 3 páginas.')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(queue.retry).toHaveBeenCalledTimes(1);
    expect(queue.discard).not.toHaveBeenCalled();
  });

  it('M03-R18 leads to the consents when the AI consent is missing', async () => {
    const { onConsents, queue } = await renderProgress({
      phase: 'paused',
      reason: 'consentRequired',
      uploaded: 3,
      total: 3,
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Revisar permisos' }));
    expect(onConsents).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
    expect(queue.retry).not.toHaveBeenCalled();
  });

  it('M03-R20 asks before discarding the upload, then goes to Material', async () => {
    const { queue, confirm, onGoToMaterial } = await renderProgress({
      phase: 'paused',
      reason: 'aiBudgetExceeded',
      uploaded: 3,
      total: 3,
    });
    expect(
      screen.getByText('Su familia alcanzó el límite de uso de IA de este mes.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Descartar la subida' }));
    await waitFor(() => expect(onGoToMaterial).toHaveBeenCalled());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(queue.discard).toHaveBeenCalledTimes(1);
  });
});

describe('M03-R08 processing', () => {
  it('M03-AC03 moves from "Procesando…" to ready to review without a reload', async () => {
    jest.useFakeTimers({ now: NOW });
    try {
      const { getMaterial, onReview } = await renderProgress(
        { phase: 'done', material: processing() },
        [processing(), mockMaterial('needs_confirmation')],
      );
      expect(await screen.findByRole('header', { name: 'Procesando…' })).toBeOnTheScreen();
      expect(screen.getByText(/Suele tardar menos de un minuto/)).toBeOnTheScreen();

      await act(async () => {
        await jest.advanceTimersByTimeAsync(MATERIAL_POLL_MS);
      });

      expect(await screen.findByRole('header', { name: 'Listo para revisar' })).toBeOnTheScreen();
      expect(screen.getByText(/antes de que Sofi lo estudie/)).toBeOnTheScreen();
      expect(getMaterial).toHaveBeenCalledTimes(2);

      // M03-R09: straight to the review.
      await fireEvent.press(screen.getByRole('button', { name: 'Revisar ahora' }));
      expect(onReview).toHaveBeenCalledWith(processing().id);
    } finally {
      jest.useRealTimers();
    }
  });

  it('follows the queue from creating to processing', async () => {
    const { set, getMaterial } = await renderProgress({ phase: 'creating', total: 2 }, [
      processing(),
    ]);
    expect(screen.getByRole('header', { name: 'Juntando las páginas…' })).toBeOnTheScreen();
    await act(async () => set({ phase: 'done', material: processing() }));
    expect(await screen.findByRole('header', { name: 'Procesando…' })).toBeOnTheScreen();
    await waitFor(() => expect(getMaterial).toHaveBeenCalledTimes(1));
    // Let the status and the students' queries settle before the test ends.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  });

  it('says there is no upload when the queue is empty', async () => {
    await renderProgress({ phase: 'idle' });
    expect(screen.getByText('No hay ninguna subida en curso.')).toBeOnTheScreen();
  });
});

describe('progressView', () => {
  it('turns the queue and the latest status into what the screen shows', () => {
    const created = processing();
    expect(
      progressView({ phase: 'uploading', current: 1, total: 4, progress: 1.4 }, undefined, NOW),
    ).toEqual({
      kind: 'uploading',
      current: 1,
      total: 4,
      percent: 100,
    });
    expect(progressView({ phase: 'done', material: created }, undefined, NOW)).toEqual({
      kind: 'processing',
      takingLong: false,
    });
    expect(progressView({ phase: 'done', material: created }, mockMaterial('ready'), NOW)).toEqual({
      kind: 'ready',
    });
    expect(progressView({ phase: 'done', material: created }, mockMaterial('failed'), NOW)).toEqual(
      { kind: 'failed' },
    );
    // Five minutes after it was created: "Está tardando más de lo normal".
    expect(progressView({ phase: 'done', material: created }, created, NOW + 5 * 60_000)).toEqual({
      kind: 'processing',
      takingLong: true,
    });
  });
});
