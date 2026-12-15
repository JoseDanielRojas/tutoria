import type { ConfirmMaterialRequest, Material } from '@tutoria/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import type { M1Result } from '@/api/m1';
import type { M3Api } from '@/api/m3';
import { mockStudent } from '@/api/mocks/m1';
import {
  MOCK_M3_IDS,
  mockConfirmResponse,
  mockDetection,
  mockMaterial,
  mockSubject,
  mockTopic,
  mockTopicDetail,
} from '@/api/mocks/m3';
import { createLogger, type Logger, type LogSink } from '@/lib/logger';
import { renderWithProviders } from '@/test/render';
import { expectNamedControls } from '@/test/a11y';

import { MaterialDetail } from './MaterialReview';

const NOW = Date.parse('2026-12-10T15:02:00.000Z');
const ok = <T,>(data: T): Promise<M1Result<T>> => Promise.resolve({ ok: true, data });

function fakeApi(material: Material, confirm = () => ok(mockConfirmResponse())) {
  const confirmMaterial = jest.fn((_id: string, _body: ConfirmMaterialRequest, _key?: string) =>
    confirm(),
  );
  const api = {
    getMaterial: jest.fn(() => ok(material)),
    listMaterials: jest.fn(() => ok({ materials: [], nextBefore: null })),
    listSubjects: jest.fn(() =>
      ok({
        subjects: [
          mockSubject(),
          mockSubject({ id: MOCK_M3_IDS.science, code: 'science', nameEs: 'Ciencias' }),
        ],
      }),
    ),
    listTopics: jest.fn((_student: string, subjectId?: string) =>
      ok({ topics: subjectId === MOCK_M3_IDS.math ? [mockTopic()] : [] }),
    ),
    getTopic: jest.fn(() => ok(mockTopicDetail())),
    confirmMaterial,
  };
  return { api: api as unknown as M3Api, confirmMaterial, calls: api };
}

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((client) => client.clear());
});

async function renderReview(
  material: Material,
  options: { confirm?: () => ReturnType<typeof ok> } = {},
) {
  const { api, confirmMaterial, calls } = fakeApi(material, options.confirm as never);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  });
  clients.push(client);
  const handlers = {
    onBack: jest.fn(),
    onConfirmed: jest.fn(),
    onRetake: jest.fn(),
    onUploadAgain: jest.fn(),
    onConsents: jest.fn(),
  };
  // The real logger behind a spy: tests see both the raw call and what would leave the device.
  const logged: Parameters<LogSink>[0][] = [];
  const scrubbed = createLogger((event) => logged.push(event));
  const log: Logger = { event: jest.fn((name, data) => scrubbed.event(name, data)) };
  await renderWithProviders(
    <QueryClientProvider client={client}>
      <MaterialDetail
        materialId={material.id}
        api={api}
        m1={{ listStudents: jest.fn(() => ok({ students: [mockStudent()] })) } as never}
        now={() => NOW}
        log={log}
        {...handlers}
      />
    </QueryClientProvider>,
  );
  await screen.findByRole('header', { name: 'Revise lo que encontramos' });
  await screen.findByRole('radio', { name: 'Matemáticas' });
  return { confirmMaterial, calls, log, logged, ...handlers };
}

const confirmButton = () => screen.getByRole('button', { name: 'Confirmar' });
const lastBody = (mock: jest.Mock) => mock.mock.calls.at(-1)?.[1] as ConfirmMaterialRequest;

describe('M03-R09 M03-R10 review', () => {
  it('M03-AC04 preselects no topic, then confirms a new topic with 4 pillars', async () => {
    const { confirmMaterial, onConfirmed, log } = await renderReview(
      mockMaterial('needs_confirmation'),
    );

    for (const radio of [/^Agregar a un tema existente/, /^Tema nuevo/]) {
      expect(screen.getByRole('radio', { name: radio })).not.toBeChecked();
    }
    expect(screen.getByRole('radio', { name: 'Tema nuevo, Sugerido' })).toBeOnTheScreen();
    expect(confirmButton()).toBeDisabled();
    expect(screen.getByText('Elija un tema para confirmar.')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('radio', { name: /^Tema nuevo/ }));
    expect(screen.getByLabelText('Nombre del tema')).toHaveDisplayValue('Fracciones');
    expect(screen.getByLabelText('Pilar 3')).toHaveDisplayValue('Fracciones equivalentes');

    await fireEvent.press(screen.getByRole('button', { name: 'Agregar pilar' }));
    await fireEvent.changeText(screen.getByLabelText('Pilar 4'), 'Sumar fracciones');
    await fireEvent.changeText(screen.getByLabelText('Pilar 1'), 'Partes de un entero');
    expect(confirmButton()).toBeEnabled();

    await fireEvent.press(confirmButton());
    await waitFor(() => expect(onConfirmed).toHaveBeenCalled());

    const body = lastBody(confirmMaterial);
    expect(body).toEqual({
      subjectId: MOCK_M3_IDS.math,
      newTopic: { title: 'Fracciones' },
      objectives: [
        { title: 'Partes de un entero' },
        { title: 'Comparar fracciones' },
        { title: 'Fracciones equivalentes' },
        { title: 'Sumar fracciones' },
      ],
    });
    expect(confirmMaterial.mock.calls[0]?.[2]).toMatch(/^confirm-/);
    // M03-R20: ids and counts only, never topic or pillar titles.
    const logged = JSON.stringify((log.event as jest.Mock).mock.calls);
    expect(logged).not.toMatch(/Fracciones|Sumar|entero/);
  });

  it('keeps "Confirmar" disabled below 3 pillars or with an empty one', async () => {
    await renderReview(mockMaterial('needs_confirmation'));
    await fireEvent.press(screen.getByRole('radio', { name: /^Tema nuevo/ }));

    await fireEvent.press(screen.getByRole('button', { name: 'Quitar el pilar 3' }));
    expect(screen.getByText('Falta 1 pilar.')).toBeOnTheScreen();
    expect(confirmButton()).toBeDisabled();

    // The removed detected pillar comes back as a suggestion.
    await fireEvent.press(
      screen.getByRole('button', { name: 'Agregar el pilar Fracciones equivalentes' }),
    );
    expect(confirmButton()).toBeEnabled();

    await fireEvent.changeText(screen.getByLabelText('Pilar 2'), '   ');
    expect(confirmButton()).toBeDisabled();
  });

  it('M03-AC05 an existing topic keeps its pillars and stops adding at 6', async () => {
    const material = mockMaterial('needs_confirmation', {
      detection: mockDetection({
        proposal: { action: 'existing_topic', topicId: MOCK_M3_IDS.topic, similarity: 0.91 },
        objectives: [
          { title: 'Comparar fracciones', templateObjectiveId: null },
          { title: 'Sumar fracciones', templateObjectiveId: null },
          { title: 'Restar fracciones', templateObjectiveId: null },
          { title: 'Fracciones mixtas', templateObjectiveId: null },
        ],
      }),
    });
    const { confirmMaterial, onConfirmed } = await renderReview(material);

    expect(
      screen.getByRole('radio', { name: 'Agregar a un tema existente, Sugerido' }),
    ).not.toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: /^Agregar a un tema existente/ }));
    const topic = await screen.findByRole('radio', { name: 'Fracciones, Sugerido' });
    expect(topic).not.toBeChecked();
    await fireEvent.press(topic);

    expect(await screen.findByLabelText('Pilar 3')).toHaveDisplayValue('Fracciones equivalentes');
    expect(screen.queryByRole('button', { name: /^Quitar el pilar/ })).toBeNull();
    expect(screen.getByText(/puede cambiarle el nombre, no quitarlo/)).toBeOnTheScreen();
    // "Comparar fracciones" is already in the topic: only the other three are offered.
    expect(
      screen.queryByRole('button', { name: 'Agregar el pilar Comparar fracciones' }),
    ).toBeNull();

    await fireEvent.changeText(screen.getByLabelText('Pilar 2'), 'Comparar dos fracciones');
    await fireEvent.press(
      screen.getByRole('button', { name: 'Agregar el pilar Sumar fracciones' }),
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'Agregar el pilar Restar fracciones' }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Agregar pilar' }));
    await fireEvent.changeText(screen.getByLabelText('Pilar 6'), 'Problemas con fracciones');

    expect(screen.getByText('Ya hay 6 pilares, el máximo.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Agregar pilar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Agregar el pilar Fracciones mixtas' })).toBeNull();

    await fireEvent.press(confirmButton());
    await waitFor(() => expect(onConfirmed).toHaveBeenCalled());
    expect(lastBody(confirmMaterial)).toEqual({
      subjectId: MOCK_M3_IDS.math,
      topicId: MOCK_M3_IDS.topic,
      objectives: [
        { id: expect.any(String), title: 'Comparar dos fracciones' },
        { title: 'Sumar fracciones' },
        { title: 'Restar fracciones' },
        { title: 'Problemas con fracciones' },
      ],
    });
  });

  it('M03-R10 changing the subject drops the existing topic chosen', async () => {
    const { calls } = await renderReview(mockMaterial('needs_confirmation'));
    await fireEvent.press(screen.getByRole('radio', { name: /^Agregar a un tema existente/ }));
    await fireEvent.press(await screen.findByRole('radio', { name: 'Fracciones' }));
    expect(await screen.findByLabelText('Pilar 1')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('radio', { name: 'Ciencias' }));
    await waitFor(() =>
      expect(calls.listTopics).toHaveBeenLastCalledWith(expect.any(String), MOCK_M3_IDS.science),
    );
    expect(await screen.findByText('Todavía no hay temas de esta materia.')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Pilar 1')).toBeNull();
    expect(confirmButton()).toBeDisabled();
  });

  it('M03-AC10 logs no topic or pillar title and no signed URL when confirming', async () => {
    const { confirmMaterial, onConfirmed, logged } = await renderReview(
      mockMaterial('needs_confirmation'),
    );
    await fireEvent.press(screen.getByRole('radio', { name: /^Tema nuevo/ }));
    await fireEvent.press(confirmButton());
    await waitFor(() => expect(onConfirmed).toHaveBeenCalled());

    const body = lastBody(confirmMaterial);
    const titles = [
      ...body.objectives.map(({ title }) => title),
      ...(body.newTopic ? [body.newTopic.title] : []),
    ];
    expect(titles.length).toBeGreaterThan(1);
    const sent = JSON.stringify(logged);
    for (const title of titles) expect(sent).not.toContain(title);
    expect(sent).not.toMatch(/https?:|token=/);
    expect(logged).toContainEqual({
      name: 'materials.confirmed',
      data: {
        materialId: MOCK_M3_IDS.material,
        pillarCount: body.objectives.length,
        kind: 'new_topic',
      },
    });
  });

  it('says so when confirming fails offline, and keeps the form', async () => {
    const { onConfirmed, log } = await renderReview(mockMaterial('needs_confirmation'), {
      confirm: () => Promise.resolve({ ok: false, error: { kind: 'offline' } }) as never,
    });
    await fireEvent.press(screen.getByRole('radio', { name: /^Tema nuevo/ }));
    await fireEvent.press(confirmButton());

    expect(
      await screen.findByText('Sin conexión. Intente de nuevo cuando vuelva la conexión.'),
    ).toBeOnTheScreen();
    expect(onConfirmed).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Pilar 1')).toBeOnTheScreen();
    expect(log.event).toHaveBeenCalledWith('materials.confirm_failed', {
      materialId: MOCK_M3_IDS.material,
      kind: 'offline',
    });
  });
});

describe('M03-R12 warnings', () => {
  it('M03-AC06 marks a page with legibility 0.3 and still lets the guardian confirm', async () => {
    const material = mockMaterial('needs_confirmation', {
      detection: mockDetection({
        warnings: ['ILLEGIBLE_PAGE', 'MULTIPLE_TOPICS', 'CONTAINS_PERSONAL_DATA'],
        pages: [
          { pageNumber: 1, legibility: 0.95 },
          { pageNumber: 2, legibility: 0.3 },
        ],
      }),
    });
    material.pages = material.pages.map((page) =>
      page.pageNumber === 2 ? { ...page, legibility: 0.3 } : page,
    );
    const { onRetake, onConfirmed } = await renderReview(material);

    expect(
      screen.getByText('La página 2 se ve borrosa. Tómela otra vez para que Frankie la lea bien.'),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('imagebutton', {
        name: 'Página 2 de 2, se ve borrosa. Toque para ampliar',
      }),
    ).toBeOnTheScreen();
    expect(screen.getByText(/más de un tema/)).toBeOnTheScreen();
    expect(screen.getByText(/datos personales/)).toBeOnTheScreen();
    // M03-AC11: every control here has a name for screen readers.
    expectNamedControls();
    // The page message covers ILLEGIBLE_PAGE: no second, generic one.
    expect(
      screen.queryByText('Alguna página se ve borrosa. Si puede, tómela otra vez.'),
    ).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Volver a tomar la página 2' }));
    expect(onRetake).toHaveBeenCalledWith(2);

    await fireEvent.press(screen.getByRole('radio', { name: /^Tema nuevo/ }));
    await fireEvent.press(confirmButton());
    await waitFor(() => expect(onConfirmed).toHaveBeenCalled());
  });

  it('M03-R09 enlarges a page and closes it', async () => {
    await renderReview(mockMaterial('needs_confirmation'));
    await fireEvent.press(
      screen.getByRole('imagebutton', { name: 'Página 1 de 2. Toque para ampliar' }),
    );
    const close = screen.getByRole('button', { name: 'Cerrar' });
    await fireEvent.press(close);
    expect(screen.queryByRole('button', { name: 'Cerrar' })).toBeNull();
  });
});

/** Any material that is not under review: no subject or topic queries wait on it. */
async function renderDetail(material: Material) {
  const { api } = fakeApi(material);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const handlers = {
    onBack: jest.fn(),
    onConfirmed: jest.fn(),
    onUploadAgain: jest.fn(),
    onConsents: jest.fn(),
  };
  await renderWithProviders(
    <QueryClientProvider client={client}>
      <MaterialDetail materialId={material.id} api={api} now={() => NOW} {...handlers} />
    </QueryClientProvider>,
  );
  return handlers;
}

describe('M03-R09 other states', () => {
  it('shows a material still processing with the way back', async () => {
    const { onBack } = await renderDetail(mockMaterial('processing'));
    expect(await screen.findByText('Frankie todavía está leyendo las páginas.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Volver a Material' }));
    expect(onBack).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull();
  });
});

describe('M03-R15 failed material', () => {
  it.each([
    ['AI_UNAVAILABLE', /no pudo leer las páginas en este momento/],
    ['AI_BUDGET_EXCEEDED', /^Su familia alcanzó el límite de uso de IA de este mes\.$/],
    ['UPLOAD_MISSING', /^Las páginas no llegaron bien\. Súbalas de nuevo\.$/],
    ['INTERNAL', /^Las páginas no llegaron bien\. Súbalas de nuevo\.$/],
    [null, /^Las páginas no llegaron bien\. Súbalas de nuevo\.$/],
  ] as const)('M03-R15 explains %s in plain words', async (error, message) => {
    await renderDetail(mockMaterial('failed', { error }));
    expect(
      await screen.findByRole('header', { name: 'No pudimos leer este material' }),
    ).toBeOnTheScreen();
    expect(screen.getByText(message)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Revisar permisos' })).toBeNull();
  });

  it('M03-R15 "Subir de nuevo" starts a new upload for the same student and subject', async () => {
    const { onUploadAgain } = await renderDetail(
      mockMaterial('failed', { error: 'AI_UNAVAILABLE', subjectId: MOCK_M3_IDS.math }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Subir de nuevo' }));
    expect(onUploadAgain).toHaveBeenCalledWith({
      studentId: mockStudent().id,
      subjectId: MOCK_M3_IDS.math,
    });
    // Discarding waits for the discard endpoint (M03-R14, task 11).
    expect(screen.queryByRole('button', { name: /Descartar/ })).toBeNull();
  });

  it('leads to the consents when the AI consent was missing', async () => {
    const { onConsents, onBack } = await renderDetail(
      mockMaterial('failed', { error: 'CONSENT_REQUIRED' }),
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Revisar permisos' }));
    expect(onConsents).toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Volver a Material' }));
    expect(onBack).toHaveBeenCalled();
  });
});
