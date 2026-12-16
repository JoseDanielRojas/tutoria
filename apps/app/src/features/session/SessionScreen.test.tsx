import type { SessionState } from '@tutoria/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import type { ApiClient, ApiRequest, ApiResult } from '@/api/client';
import type { M1Result } from '@/api/m1';
import type { M3Api } from '@/api/m3';
import type { M5Api } from '@/api/m5';
import { mockSubjects, mockTopicDetail } from '@/api/mocks/m3';
import {
  fakeByteStream,
  mockResumedSessionState,
  mockSessionState,
  retryableErrorTurnEvents,
  startTurnEvents,
  toSseText,
} from '@/api/mocks/m5';
import { expectNamedControls } from '@/test/a11y';
import { renderWithProviders } from '@/test/render';

import { SessionScreen } from './SessionScreen';

const ok = <T,>(data: T): Promise<M1Result<T>> => Promise.resolve({ ok: true, data });

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((client) => client.clear());
  jest.restoreAllMocks();
});

function setWidth(width: number) {
  const metrics = { width, height: 900, scale: 2, fontScale: 1 };
  jest.spyOn(Dimensions, 'get').mockReturnValue(metrics);
}

/** A client whose turn requests stream `streams` in order. */
function streamingClient(streams: string[]) {
  const requests: ApiRequest[] = [];
  const client: ApiClient = {
    request: jest.fn(async (request: ApiRequest): Promise<ApiResult> => {
      requests.push(request);
      const text = streams.shift() ?? '';
      return {
        ok: true,
        status: 200,
        data: null,
        stream: { body: fakeByteStream([text]).body, headers: { get: () => null } },
      };
    }),
  };
  return { client, requests };
}

async function renderSession(
  state: SessionState | M1Result<SessionState>,
  { streams = [] as string[], width = 390 } = {},
) {
  setWidth(width);
  const result: M1Result<SessionState> = 'ok' in state ? state : { ok: true, data: state };
  const api = {
    getSession: jest.fn(() => Promise.resolve(result)),
  } as unknown as jest.Mocked<M5Api>;
  const topicApi = {
    getTopic: jest.fn(() => ok(mockTopicDetail())),
    listSubjects: jest.fn(() => ok({ subjects: mockSubjects })),
  } as unknown as M3Api;
  const { client, requests } = streamingClient(streams);
  const onPause = jest.fn();
  const onBackToToday = jest.fn();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(queryClient);
  await renderWithProviders(
    <QueryClientProvider client={queryClient}>
      <SessionScreen
        sessionId={
          state && 'session' in state ? state.session.id : 'e3a0b8c2-7f5d-4a6e-9c1f-9e0f1a2b3c15'
        }
        api={api}
        client={client}
        topicApi={topicApi}
        onPause={onPause}
        onBackToToday={onBackToToday}
      />
    </QueryClientProvider>,
  );
  return { api, topicApi, requests, onPause, onBackToToday };
}

describe('M05-R01 opening a session', () => {
  it('sends the start turn of a new session and shows Frankie’s text', async () => {
    const { requests } = await renderSession(mockSessionState(), {
      streams: [toSseText(startTurnEvents)],
    });

    // The file's first render pays the cold load of the screen: more than the 1 s default when
    // the whole suite runs in parallel.
    expect(
      await screen.findByText(
        '¡Hola! Hoy vemos fracciones equivalentes. Son fracciones que valen lo mismo.',
        {},
        { timeout: 5000 },
      ),
    ).toBeTruthy();
    expect(requests).toHaveLength(1);
    expect(requests[0]?.body).toMatchObject({ input: { kind: 'start' } });
  });

  it('shows the topic title and subject in the top bar', async () => {
    await renderSession(mockResumedSessionState());
    expect(await screen.findByRole('header', { name: 'Fracciones' })).toBeTruthy();
    expect(await screen.findByText('Matemáticas')).toBeTruthy();
  });
});

describe('M05-AC07 resuming on another device', () => {
  it('shows the messages, the pillars and the board of GET /v1/sessions/:id, with no start turn', async () => {
    const { requests } = await renderSession(mockResumedSessionState());

    expect(
      await screen.findByText(
        '¡Hola! Hoy vemos fracciones equivalentes. Son fracciones que valen lo mismo.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Ya entendí')).toBeTruthy();
    expect(screen.getByText('Veamos si quedó claro.')).toBeTruthy();
    expect(
      screen.getByLabelText('Pilar 1, Qué es una fracción equivalente, Comprobando'),
    ).toBeTruthy();
    expect(screen.getByLabelText('Pilar 2, Amplificar fracciones, Pendiente')).toBeTruthy();
    expect(requests).toHaveLength(0);
  });
});

describe('M05-AC12 phone and tablet layouts', () => {
  it('stacks the zones on a phone and the board can be shown and hidden', async () => {
    await renderSession(mockResumedSessionState(), { width: 390 });
    await screen.findByText('Veamos si quedó claro.');

    expect(screen.getByTestId('session-stacked')).toBeTruthy();
    // Resumed boards start closed; the student opens it.
    expect(screen.queryByText('\\frac{1}{2} = \\frac{2}{4}')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Pizarra: Mostrar' }));
    expect(screen.getByText('\\frac{1}{2} = \\frac{2}{4}')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Pizarra: Ocultar' }));
    expect(screen.queryByText('\\frac{1}{2} = \\frac{2}{4}')).toBeNull();
  });

  it('opens the phone board by itself when a new whiteboard arrives', async () => {
    await renderSession(mockSessionState(), { streams: [toSseText(startTurnEvents)] });
    expect(await screen.findByText('\\frac{1}{2} = \\frac{2}{4}')).toBeTruthy();
  });

  it('puts conversation and board side by side on a tablet, board always shown', async () => {
    await renderSession(mockResumedSessionState(), { width: 1024 });
    await screen.findByText('Veamos si quedó claro.');

    expect(screen.getByTestId('session-wide')).toBeTruthy();
    expect(screen.getByText('\\frac{1}{2} = \\frac{2}{4}')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Pizarra:/ })).toBeNull();
  });
});

describe('M05-R15 «Pausa»', () => {
  it('goes back without a request', async () => {
    const { onPause, requests } = await renderSession(mockResumedSessionState());
    await fireEvent.press(await screen.findByRole('button', { name: 'Pausa' }));
    expect(onPause).toHaveBeenCalledTimes(1);
    expect(requests).toHaveLength(0);
  });
});

describe('M05-R23 loading, offline and errors', () => {
  it('shows the loading state while the session loads', async () => {
    setWidth(390);
    const api = { getSession: jest.fn(() => new Promise(() => undefined)) } as unknown as M5Api;
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    clients.push(queryClient);
    await renderWithProviders(
      <QueryClientProvider client={queryClient}>
        <SessionScreen sessionId="s1" api={api} onPause={jest.fn()} onBackToToday={jest.fn()} />
      </QueryClientProvider>,
    );
    expect(screen.getByText('Preparando tu clase…')).toBeTruthy();
  });

  it('offline: says so, retries the load and goes back to Hoy', async () => {
    const { api, onBackToToday } = await renderSession({ ok: false, error: { kind: 'offline' } });

    expect(await screen.findByText('Sin conexión. Revisa tu internet.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(api.getSession).toHaveBeenCalledTimes(2));
    await fireEvent.press(screen.getByRole('button', { name: 'Volver a Hoy' }));
    expect(onBackToToday).toHaveBeenCalledTimes(1);
  });

  it('M05-R19 a turn that fails shows a calm message and «Reintentar» with the same turn', async () => {
    const { requests } = await renderSession(mockSessionState(), {
      streams: [toSseText(retryableErrorTurnEvents), toSseText(startTurnEvents)],
    });

    expect(await screen.findByText('Frankie no pudo responder esta vez.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(
      await screen.findByText(
        '¡Hola! Hoy vemos fracciones equivalentes. Son fracciones que valen lo mismo.',
      ),
    ).toBeTruthy();
    const ids = requests.map((r) => (r.body as { clientTurnId: string }).clientTurnId);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });
});

describe('M05-R21 accessibility', () => {
  it('names every control and labels each pillar with number, title and status', async () => {
    await renderSession(mockResumedSessionState());
    await screen.findByText('Veamos si quedó claro.');
    expect(expectNamedControls()).toEqual(expect.arrayContaining(['Pausa', 'Pizarra: Mostrar']));
    expect(screen.getByLabelText('Pilar 3, Simplificar fracciones, Pendiente')).toBeTruthy();
  });
});
