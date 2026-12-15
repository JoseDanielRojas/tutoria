import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { mockMaterial } from '@/api/mocks/m3';
import { renderWithProviders } from '@/test/render';
import { expectNamedControls } from '@/test/a11y';

import { StudentUploadStatus } from './StudentUploadStatus';
import type { UploadJob, UploadQueue, UploadState } from './upload-queue';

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

async function renderStatus(state: UploadState) {
  const { queue, set } = fakeQueue(state);
  const handlers = {
    onUploadAnother: jest.fn(),
    onGoHome: jest.fn(),
    onBlocked: jest.fn(),
    confirm: jest.fn(async () => true),
    speak: jest.fn(),
  };
  await renderWithProviders(<StudentUploadStatus queue={queue} {...handlers} />);
  return { queue, set, ...handlers };
}

describe('M03-R16 student upload', () => {
  it('M03-AC07 shows the done message and nothing leads to the review', async () => {
    const { set, onUploadAnother, onGoHome, speak } = await renderStatus({
      phase: 'uploading',
      current: 1,
      total: 2,
      progress: 0.25,
    });
    expect(screen.getByRole('header', { name: 'Subiendo página 1 de 2' })).toBeOnTheScreen();
    expect(screen.getByText(/^Puedes salir de esta pantalla/)).toBeOnTheScreen();

    await act(async () => set({ phase: 'done', material: mockMaterial('processing') }));

    expect(screen.getByRole('header', { name: '¡Listo!' })).toBeOnTheScreen();
    expect(
      screen.getByText('Tu encargado lo va a revisar. Después lo vas a ver en tus materias.'),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Revisar/ })).toBeNull();
    // M03-AC11: every control here has a name for screen readers.
    expectNamedControls();
    expect(screen.queryByText(/Procesando/)).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Escuchar' }));
    expect(speak).toHaveBeenCalledWith(
      '¡Listo! Tu encargado lo va a revisar. Después lo vas a ver en tus materias.',
      expect.any(String),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Subir otra' }));
    expect(onUploadAnother).toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Volver a Hoy' }));
    expect(onGoHome).toHaveBeenCalled();
  });

  it('M03-AC08 keeps the pages offline and resumes on "Reintentar"', async () => {
    const { queue } = await renderStatus({
      phase: 'paused',
      reason: 'offline',
      uploaded: 1,
      total: 2,
    });
    expect(
      screen.getByRole('header', {
        name: 'Sin conexión. Tus páginas se guardan aquí hasta que vuelva la conexión.',
      }),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(queue.retry).toHaveBeenCalled();
  });

  it('M03-R18 goes to the blocked state when a consent is missing', async () => {
    const { onBlocked } = await renderStatus({
      phase: 'paused',
      reason: 'consentRequired',
      uploaded: 2,
      total: 2,
    });
    await waitFor(() => expect(onBlocked).toHaveBeenCalled());
  });

  it('asks the student to tell the guardian at the AI limit, without retry', async () => {
    const { queue, onGoHome } = await renderStatus({
      phase: 'paused',
      reason: 'aiBudgetExceeded',
      uploaded: 2,
      total: 2,
    });
    expect(
      screen.getByRole('header', {
        name: 'Ahora no se puede subir material. Avísale a tu encargado.',
      }),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Descartar la subida' }));
    await waitFor(() => expect(onGoHome).toHaveBeenCalled());
    expect(queue.discard).toHaveBeenCalled();
  });
});
