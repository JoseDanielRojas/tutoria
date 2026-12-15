import type { MaterialSummary, Student } from '@tutoria/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';

import type { M1Result } from '@/api/m1';
import type { M3Api } from '@/api/m3';
import { MOCK_IDS, mockStudent } from '@/api/mocks/m1';
import { MOCK_M3_IDS, mockMaterialSummary, mockSubject } from '@/api/mocks/m3';
import { renderWithProviders } from '@/test/render';
import { expectNamedControls } from '@/test/a11y';

import { MaterialTab } from './MaterialTab';
import { useGuardianTabDots } from './material-tab-dot';
import { LIST_POLL_MS } from './materials-api';

const NOW = Date.parse('2026-12-10T15:02:00.000Z');
const MATEO = '1f2e3d4c-5b6a-4789-8a0b-1c2d3e4f5a6b';

const ok = <T,>(data: T): Promise<M1Result<T>> => Promise.resolve({ ok: true, data });
const offline = <T,>(): Promise<M1Result<T>> =>
  Promise.resolve({ ok: false, error: { kind: 'offline' } });

function fakeApis({
  students = [mockStudent()],
  lists = {},
}: {
  students?: Student[];
  lists?: Record<string, MaterialSummary[][]>;
} = {}) {
  const listStudents = jest.fn(() => ok({ students }));
  const listMaterials = jest.fn((_auth: string, studentId: string) => {
    const answers = lists[studentId] ?? [[]];
    const next = answers.length > 1 ? answers.shift()! : answers[0]!;
    return ok({ materials: next, nextBefore: null });
  });
  const listSubjects = jest.fn(() =>
    ok({
      subjects: [
        mockSubject(),
        mockSubject({ id: MOCK_M3_IDS.science, code: 'science', nameEs: 'Ciencias' }),
      ],
    }),
  );
  return {
    m1: { listStudents } as never,
    api: { listMaterials, listSubjects } as unknown as M3Api,
    listStudents,
    listMaterials,
  };
}

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((client) => client.clear());
});

function DotProbe(props: Parameters<typeof useGuardianTabDots>[0]) {
  const dots = useGuardianTabDots(props);
  return <Text testID="dot">{dots.material ?? 'none'}</Text>;
}

async function renderTab(apis: ReturnType<typeof fakeApis>, onAddStudent = jest.fn()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  const onUpload = jest.fn();
  await renderWithProviders(
    <QueryClientProvider client={client}>
      <MaterialTab
        onAddStudent={onAddStudent}
        onUpload={onUpload}
        m1={apis.m1}
        api={apis.api}
        now={() => NOW}
      />
      <DotProbe m1={apis.m1} api={apis.api} />
    </QueryClientProvider>,
  );
  return { onAddStudent, onUpload };
}

const group = (name: string) => screen.getByRole('header', { name });

describe('M03-R01 Material tab', () => {
  it('M03-R01 shows each material with its subject, pages and age, grouped', async () => {
    const apis = fakeApis({
      lists: {
        [MOCK_IDS.student]: [
          [
            mockMaterialSummary({ status: 'needs_confirmation', pageCount: 3 }),
            mockMaterialSummary({
              id: MOCK_M3_IDS.secondMaterial,
              status: 'ready',
              title: 'El ciclo del agua',
              subjectId: MOCK_M3_IDS.science,
              createdAt: '2026-12-08T15:00:00.000Z',
            }),
            mockMaterialSummary({
              id: MOCK_M3_IDS.topic,
              status: 'failed',
              error: 'AI_UNAVAILABLE',
              subjectId: null,
              pageCount: 1,
              createdAt: '2026-11-20T15:00:00.000Z',
            }),
          ],
        ],
      },
    });
    await renderTab(apis);

    expect(await screen.findByRole('header', { name: 'Para revisar' })).toBeOnTheScreen();
    expect(group('Listos')).toBeOnTheScreen();
    expect(group('Con problema')).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Procesando' })).toBeNull();
    await waitFor(() =>
      expect(
        screen.getByLabelText('Matemáticas, 3 páginas · hace 2 minutos, Revisar'),
      ).toBeOnTheScreen(),
    );
    expect(
      screen.getByLabelText('El ciclo del agua, Ciencias · 2 páginas · hace 2 días, Listo'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Sin materia, 1 página · el 20 nov/)).toBeOnTheScreen();
    // One student: no chips.
    expect(screen.queryByRole('radiogroup')).toBeNull();
    // M03-AC11: every control here has a name for screen readers.
    expectNamedControls();
  });

  it('M03-AC03 moves a processing material to "Para revisar" and shows the tab dot, without a reload', async () => {
    jest.useFakeTimers({ now: NOW });
    try {
      const apis = fakeApis({
        lists: {
          [MOCK_IDS.student]: [
            [mockMaterialSummary({ status: 'processing', createdAt: '2026-12-10T15:01:30.000Z' })],
            [mockMaterialSummary({ status: 'needs_confirmation' })],
          ],
        },
      });
      await renderTab(apis);

      expect(await screen.findByRole('header', { name: 'Procesando' })).toBeOnTheScreen();
      expect(screen.getByText('Leyendo las páginas…')).toBeOnTheScreen();
      expect(screen.getByTestId('dot')).toHaveTextContent('none');

      await act(async () => {
        await jest.advanceTimersByTimeAsync(LIST_POLL_MS);
      });

      await waitFor(() =>
        expect(screen.getByRole('header', { name: 'Para revisar' })).toBeOnTheScreen(),
      );
      expect(screen.queryByRole('header', { name: 'Procesando' })).toBeNull();
      expect(screen.getByTestId('dot')).toHaveTextContent('Material, hay material para revisar');
      // The tab and the dot read one cache entry: one request per poll, not two.
      expect(apis.listMaterials).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('M03-R02 shows the dot when another student has material to review', async () => {
    const apis = fakeApis({
      students: [mockStudent(), mockStudent({ id: MATEO, displayName: 'Mateo' })],
      lists: {
        [MOCK_IDS.student]: [[mockMaterialSummary({ status: 'ready' })]],
        [MATEO]: [[mockMaterialSummary({ studentId: MATEO, status: 'needs_confirmation' })]],
      },
    });
    await renderTab(apis);

    await waitFor(() =>
      expect(screen.getByTestId('dot')).toHaveTextContent('Material, hay material para revisar'),
    );
    expect(await screen.findByRole('header', { name: 'Listos' })).toBeOnTheScreen();

    expect(screen.getByRole('radio', { name: 'Sofi' })).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: 'Mateo' }));
    expect(await screen.findByRole('header', { name: 'Para revisar' })).toBeOnTheScreen();
    expect(await screen.findByLabelText(/^Matemáticas, .*Revisar$/)).toBeOnTheScreen();
  });

  it('M03-R19 shows the empty state for a student with no material', async () => {
    await renderTab(fakeApis());
    expect(await screen.findByText('Todavía no hay material de Sofi.')).toBeOnTheScreen();
  });

  it('M03-R03 opens the new upload for the student shown', async () => {
    const { onUpload } = await renderTab(fakeApis());
    await fireEvent.press(await screen.findByRole('button', { name: 'Subir material' }));
    expect(onUpload).toHaveBeenCalledWith(MOCK_IDS.student);
    expect(await screen.findByText('Todavía no hay material de Sofi.')).toBeOnTheScreen();
  });

  it('M03-R19 offers to retry when the list fails to load', async () => {
    const apis = fakeApis();
    apis.listMaterials.mockImplementationOnce(offline);
    await renderTab(apis);
    expect(await screen.findByText('No pudimos cargar el material.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Todavía no hay material de Sofi.')).toBeOnTheScreen();
  });

  it('M03-R19 leads to adding a student when the family has none', async () => {
    const { onAddStudent } = await renderTab(fakeApis({ students: [] }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Agregar estudiante' }));
    expect(onAddStudent).toHaveBeenCalled();
  });

  it('says the students could not load, and retries', async () => {
    const apis = fakeApis();
    apis.listStudents.mockImplementationOnce(offline);
    await renderTab(apis);
    expect(await screen.findByText('No pudimos cargar los estudiantes.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Todavía no hay material de Sofi.')).toBeOnTheScreen();
  });
});
