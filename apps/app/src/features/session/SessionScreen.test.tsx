import type { SessionState } from '@tutoria/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import type { ApiClient, ApiRequest, ApiResult } from '@/api/client';
import type { M1Result } from '@/api/m1';
import type { M3Api } from '@/api/m3';
import type { M5Api } from '@/api/m5';
import { mockSubject, mockSubjects, mockTopicDetail } from '@/api/mocks/m3';
import {
  fakeByteStream,
  mockResumedSessionState,
  mockSessionState,
  breakTurnEvents,
  correctAnswerTurnEvents,
  hintTurnEvents,
  mockChoiceQuestion,
  retryableErrorTurnEvents,
  safetyTurnEvents,
  startTurnEvents,
  summaryTurnEvents,
  toSseText,
} from '@/api/mocks/m5';
import { setLogSink, type LogSink } from '@/lib/logger';
import { expectNamedControls } from '@/test/a11y';
import { renderWithProviders } from '@/test/render';

import type { ReadAloudStore, Speaker } from './read-aloud';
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

/** A client whose turn requests stream `streams` in order, each after `gate` resolves. */
function streamingClient(streams: string[], gate: Promise<void> = Promise.resolve()) {
  const requests: ApiRequest[] = [];
  const client: ApiClient = {
    request: jest.fn(async (request: ApiRequest): Promise<ApiResult> => {
      requests.push(request);
      await gate;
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
  {
    streams = [] as string[],
    width = 390,
    grade = 4,
    english = false,
    saved = null as boolean | null,
    gate = Promise.resolve(),
  } = {},
) {
  setWidth(width);
  const result: M1Result<SessionState> = 'ok' in state ? state : { ok: true, data: state };
  const api = {
    getSession: jest.fn(() => Promise.resolve(result)),
    endSession: jest.fn(() => Promise.resolve(result)),
  } as unknown as jest.Mocked<M5Api>;
  const englishSubject = mockSubject({
    id: 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f',
    code: 'english',
    nameEs: 'Inglés',
    nameEn: 'English',
    isLanguage: true,
  });
  const topicApi = {
    getTopic: jest.fn(() =>
      ok(mockTopicDetail(english ? { grade, subjectId: englishSubject.id } : { grade })),
    ),
    listSubjects: jest.fn(() => ok({ subjects: [...mockSubjects, englishSubject] })),
  } as unknown as M3Api;
  const speaker = {
    speak: jest.fn(async () => ({ missingEnglishVoice: false })),
    stop: jest.fn(),
  } satisfies Speaker;
  const readAloudStore = {
    load: jest.fn(async () => saved),
    save: jest.fn(async () => undefined),
  } satisfies ReadAloudStore;
  const { client, requests } = streamingClient(streams, gate);
  const onPause = jest.fn();
  const onBackToToday = jest.fn();
  const onStartAssessment = jest.fn();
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
        speaker={speaker}
        readAloudStore={readAloudStore}
        onPause={onPause}
        onBackToToday={onBackToToday}
        onStartAssessment={onStartAssessment}
      />
    </QueryClientProvider>,
  );
  return {
    api,
    topicApi,
    requests,
    onPause,
    onBackToToday,
    onStartAssessment,
    speaker,
    readAloudStore,
  };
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
        <SessionScreen
          sessionId="s1"
          api={api}
          onPause={jest.fn()}
          onBackToToday={jest.fn()}
          onStartAssessment={jest.fn()}
        />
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

describe('M05-AC03 answering the pending question', () => {
  it('shows the question with its options and sends a choice with the picked option', async () => {
    const { requests } = await renderSession(mockResumedSessionState(), {
      streams: [toSseText(correctAnswerTurnEvents)],
    });

    expect(
      await screen.findByRole('header', { name: /¿Cuál fracción es equivalente/ }),
    ).toBeTruthy();
    const send = screen.getByRole('button', { name: 'Enviar' });
    expect(send).toBeDisabled();
    await fireEvent.press(screen.getByRole('radio', { name: 'Opción A: 2/4' }));
    expect(screen.getByRole('radio', { name: 'Opción A: 2/4' })).toBeChecked();
    await fireEvent.press(send);

    expect(await screen.findByText('¡Muy bien! Ahora vamos a amplificar.')).toBeTruthy();
    expect(requests[0]?.body).toMatchObject({
      input: { kind: 'choice', questionId: mockChoiceQuestion.questionId, optionIds: ['a'] },
    });
  });
});

describe('M05-AC06 help bar', () => {
  it('disables the four buttons while a turn streams and enables them after turn.completed', async () => {
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    const { requests } = await renderSession(mockSessionState(), {
      streams: [toSseText(startTurnEvents)],
      gate,
    });

    const names = ['No entendí', 'Dame una pista', 'Otro ejemplo', 'Repetir en voz alta'];
    await waitFor(() => expect(requests).toHaveLength(1));
    for (const name of names) expect(screen.getByRole('button', { name })).toBeDisabled();

    open();
    await screen.findByText(
      '¡Hola! Hoy vemos fracciones equivalentes. Son fracciones que valen lo mismo.',
    );
    for (const name of names) expect(screen.getByRole('button', { name })).toBeEnabled();
  });

  it('«Dame una pista» sends a help turn', async () => {
    const { requests } = await renderSession(mockResumedSessionState(), {
      streams: [toSseText(hintTurnEvents)],
    });
    await fireEvent.press(await screen.findByRole('button', { name: 'Dame una pista' }));
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]?.body).toMatchObject({ input: { kind: 'help', action: 'hint' } });
  });

  it('«Repetir en voz alta» reads the last tutor message and sends no request', async () => {
    const { requests, speaker } = await renderSession(mockResumedSessionState());
    await fireEvent.press(await screen.findByRole('button', { name: 'Repetir en voz alta' }));
    expect(speaker.speak).toHaveBeenCalledWith('Veamos si quedó claro.', { detect: false });
    expect(requests).toHaveLength(0);
  });
});

describe('M05-AC10 read-aloud by grade', () => {
  const hello = '¡Hola! Hoy vemos fracciones equivalentes. Son fracciones que valen lo mismo.';

  it('grade 2: on by default, each completed tutor message is read once', async () => {
    const { speaker } = await renderSession(mockSessionState(), {
      streams: [toSseText(startTurnEvents)],
      grade: 2,
    });
    await screen.findByText(hello);
    await waitFor(() => expect(speaker.speak).toHaveBeenCalledWith(hello, { detect: false }));
    expect(speaker.speak).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('switch', { name: 'Leer en voz alta' })).toBeChecked();
  });

  it('grade 6: off by default; the student can turn it on and it is saved for them', async () => {
    const { speaker, readAloudStore } = await renderSession(mockSessionState(), {
      streams: [toSseText(startTurnEvents)],
      grade: 6,
    });
    await screen.findByText(hello);
    const toggle = await screen.findByRole('switch', { name: 'Leer en voz alta' });
    expect(toggle).not.toBeChecked();
    expect(speaker.speak).not.toHaveBeenCalled();

    await fireEvent.press(toggle);
    expect(screen.getByRole('switch', { name: 'Leer en voz alta' })).toBeChecked();
    expect(readAloudStore.save).toHaveBeenCalledWith(mockSessionState().session.studentId, true);
  });

  it('a saved choice wins over the grade, and a resumed session does not re-read old messages', async () => {
    const { speaker } = await renderSession(mockResumedSessionState(), { grade: 2, saved: false });
    expect(await screen.findByRole('switch', { name: 'Leer en voz alta' })).not.toBeChecked();
    expect(speaker.speak).not.toHaveBeenCalled();
  });

  it('M05-R24 English topics read with language detection', async () => {
    const { speaker } = await renderSession(mockResumedSessionState(), { english: true });
    // Detection follows the subject, which loads after the session: wait for it.
    expect(await screen.findByText('Inglés')).toBeTruthy();
    await fireEvent.press(await screen.findByRole('button', { name: 'Repetir en voz alta' }));
    expect(speaker.speak).toHaveBeenCalledWith('Veamos si quedó claro.', { detect: true });
  });
});

/** Picks option A of the resumed session's pending question and sends it. */
async function answerA() {
  await fireEvent.press(await screen.findByRole('radio', { name: 'Opción A: 2/4' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Enviar' }));
}

describe('M05-R14 grading result', () => {
  it('shows «¡Correcto!» and the feedback under the answer', async () => {
    await renderSession(mockResumedSessionState(), {
      streams: [toSseText(correctAnswerTurnEvents)],
    });
    await answerA();
    expect(await screen.findByText('✓ ¡Correcto!')).toBeTruthy();
    expect(screen.getByText('2/4 es la mitad, igual que 1/2.')).toBeTruthy();
  });

  it('a wrong answer gets a gentle «Casi» with the feedback, never the right answer', async () => {
    await renderSession(mockResumedSessionState(), { streams: [toSseText(breakTurnEvents)] });
    await answerA();
    expect(await screen.findByText('Casi. Mira esto:')).toBeTruthy();
    expect(screen.getByText('Fíjate en el número de abajo.')).toBeTruthy();
  });
});

describe('M05-AC08 safety notice', () => {
  it('shows the protocol text calmly with help, and logs the kind only', async () => {
    const events: Parameters<LogSink>[0][] = [];
    setLogSink((event) => void events.push(event));
    try {
      await renderSession(mockResumedSessionState(), { streams: [toSseText(safetyTurnEvents)] });
      await fireEvent.press(await screen.findByRole('button', { name: 'No entendí' }));

      expect(await screen.findByRole('header', { name: 'Frankie te escucha' })).toBeTruthy();
      expect(
        screen.getByText('Gracias por contármelo. Habla con un adulto de confianza.'),
      ).toBeTruthy();
      expect(screen.getByText(/cuéntaselo a una persona adulta de confianza/)).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();

      expect(events).toContainEqual({ name: 'safety.notice', data: { kind: 'wellbeing' } });
      expect(JSON.stringify(events)).not.toMatch(/contármelo|adulto/);
    } finally {
      setLogSink(() => undefined);
    }
  });
});

describe('M05-R15 break card', () => {
  it('«Descansar» leaves like «Pausa»', async () => {
    const { onPause, requests } = await renderSession(mockResumedSessionState(), {
      streams: [toSseText(breakTurnEvents)],
    });
    await answerA();
    expect(await screen.findByRole('header', { name: '¿Descansamos un ratito?' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Descansar' }));
    expect(onPause).toHaveBeenCalledTimes(1);
    expect(requests).toHaveLength(1);
  });

  it('«Seguir un poco más» closes the card and the class goes on', async () => {
    await renderSession(mockResumedSessionState(), { streams: [toSseText(breakTurnEvents)] });
    await answerA();
    await fireEvent.press(await screen.findByRole('button', { name: 'Seguir un poco más' }));
    expect(screen.queryByRole('header', { name: '¿Descansamos un ratito?' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Dame una pista' })).toBeEnabled();
  });
});

describe('M05-AC09 summary and assessment ready', () => {
  it('shows the summary, «Hacer la evaluación» and the unprepared note', async () => {
    const { onStartAssessment, onBackToToday, api } = await renderSession(
      mockResumedSessionState(),
      { streams: [toSseText(summaryTurnEvents)] },
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Otro ejemplo' }));

    expect(await screen.findByRole('header', { name: 'Lo que aprendiste hoy' })).toBeTruthy();
    expect(screen.getByText('Las equivalentes valen lo mismo.')).toBeTruthy();
    expect(screen.getByText('Amplificar es multiplicar.')).toBeTruthy();
    expect(screen.getByText('Dominaste las fracciones equivalentes.')).toBeTruthy();
    expect(screen.getByText('Practicar simplificar.')).toBeTruthy();
    expect(
      screen.getByText('Todavía hay pilares por reforzar. Puedes hacerla igual.'),
    ).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Hacer la evaluación' }));
    expect(onStartAssessment).toHaveBeenCalledWith(mockSessionState().session.topicId);

    // The server already completed the session: «Volver a Hoy» only navigates.
    await fireEvent.press(screen.getByRole('button', { name: 'Volver a Hoy' }));
    expect(onBackToToday).toHaveBeenCalledTimes(1);
    expect(api.endSession).not.toHaveBeenCalled();
  });

  it('ends a session the server left active when the student goes back to Hoy', async () => {
    const stillActive = summaryTurnEvents.map((e) =>
      e.event === 'turn.completed' ? { ...e, data: { ...e.data, sessionStatus: 'active' } } : e,
    ) as typeof summaryTurnEvents;
    const { onBackToToday, api } = await renderSession(mockResumedSessionState(), {
      streams: [toSseText(stillActive)],
    });
    await fireEvent.press(await screen.findByRole('button', { name: 'Otro ejemplo' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Volver a Hoy' }));
    expect(api.endSession).toHaveBeenCalledWith(mockSessionState().session.id);
    expect(onBackToToday).toHaveBeenCalledTimes(1);
  });
});

describe('M05-R08 Frankie on the whiteboard', () => {
  it('greets at the top of the board when a class starts', async () => {
    await renderSession(mockSessionState(), { streams: [toSseText(startTurnEvents)] });
    expect(await screen.findByRole('image', { name: 'Frankie: te saluda' })).toBeTruthy();
  });

  it('X01-AC08 is not on screen while a verification question waits for an answer', async () => {
    await renderSession(mockResumedSessionState());
    expect(await screen.findByRole('radio', { name: 'Opción A: 2/4' })).toBeTruthy();
    expect(screen.queryByTestId('tutor-avatar')).toBeNull();
  });
});
