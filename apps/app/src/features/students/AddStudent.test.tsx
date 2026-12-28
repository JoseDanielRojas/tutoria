import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import { renderWithProviders, testQueryClient } from '@/test/render';

import { AddStudent } from './AddStudent';
import { studentsKey } from './family-students';
import type {
  CreateStudentResult,
  LegalDocument,
  StudentsApi,
  SubjectSummary,
} from './students-api';

// The native date picker has no JS implementation in Jest: a stand-in that exposes its props.
jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const Picker = (props: { testID?: string }) => <View testID={props.testID} {...props} />;
  return { __esModule: true, default: Picker, DateTimePickerAndroid: { open: jest.fn() } };
});

const DOCS: LegalDocument[] = [
  { type: 'terms', version: '1.0', url: 'https://tutoria.app/legal/terminos/1.0' },
  { type: 'minor_profile', version: '1.1', url: 'https://tutoria.app/legal/perfil/1.1' },
  { type: 'ai_processing', version: '2.0', url: 'https://tutoria.app/legal/uso-ia/2.0' },
];
const SUBJECTS: SubjectSummary[] = [
  { id: 'subject-math', name: 'Matemáticas' },
  { id: 'subject-spanish', name: 'Español' },
];

function fakeApi(overrides: Partial<StudentsApi> = {}): jest.Mocked<StudentsApi> {
  return {
    search: jest.fn(async () => []),
    getLegalDocuments: jest.fn(async () => DOCS),
    listSubjects: jest.fn(async () => SUBJECTS),
    createStudent: jest.fn(async (): Promise<CreateStudentResult> => ({
      ok: true,
      studentId: 'student-1',
    })),
    ...overrides,
  } as jest.Mocked<StudentsApi>;
}

async function setup(api = fakeApi(), client = testQueryClient()) {
  const props = { onCreated: jest.fn(), openDocument: jest.fn() };
  await renderWithProviders(
    <AddStudent step="student" title="Primer estudiante" api={api} {...props} />,
    undefined,
    client,
  );
  await screen.findByText('Perfil de menor de edad');
  return { api, ...props };
}

const continueButton = () => screen.getByRole('button', { name: 'Continuar' });

async function acceptConsents(name: string) {
  await fireEvent.press(screen.getByRole('checkbox', { name: `Autorizo el perfil de ${name}` }));
  await fireEvent.press(
    screen.getByRole('checkbox', { name: `Autorizo el uso de IA en las clases de ${name}` }),
  );
}

async function fillRequired() {
  await fireEvent.changeText(screen.getByLabelText('Nombre o apodo'), 'Sofía');
  await fireEvent.press(screen.getByRole('button', { name: 'Fecha de nacimiento: Elegir fecha' }));
  await fireEvent(screen.getByTestId('date-field-picker'), 'onChange', {}, new Date(2016, 5, 14));
  await fireEvent.press(screen.getByRole('radio', { name: '4.º grado' }));
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Fútbol' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Avatar 5' }));
  await fireEvent.changeText(screen.getByLabelText('PIN'), '2580');
  await fireEvent.changeText(screen.getByLabelText('Repita el PIN'), '2580');
}

describe('M01-R05 add-student flow', () => {
  it('M01-R05 asks only for name or nickname, never surname, ID, address or photo', async () => {
    await setup();
    expect(screen.getByText('Solo nombre o apodo, sin apellidos.')).toBeOnTheScreen();
    for (const banned of [/apellido/i, /cédula/i, /dirección/i, /foto del estudiante/i]) {
      expect(screen.queryByLabelText(banned)).toBeNull();
    }
  });

  it('M01-R04 shows the student consents unchecked, naming the student', async () => {
    await setup();
    expect(screen.getByText('v1.1')).toBeOnTheScreen();
    expect(screen.getByText('v2.0')).toBeOnTheScreen();
    expect(
      screen.getByRole('checkbox', { name: 'Autorizo el perfil de su hijo o hija' }),
    ).not.toBeChecked();
    await fireEvent.changeText(screen.getByLabelText('Nombre o apodo'), 'Sofía');
    expect(screen.getByText(/crear el perfil de Sofía/)).toBeOnTheScreen();
    expect(
      screen.getByRole('checkbox', { name: 'Autorizo el uso de IA en las clases de Sofía' }),
    ).not.toBeChecked();
    expect(continueButton()).toBeDisabled();
  });

  it('M01-R05 the level follows the grade and can be changed to advanced', async () => {
    await setup();
    expect(screen.queryByRole('radio', { name: 'Primaria' })).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: '8.º grado' }));
    expect(screen.getByRole('radio', { name: 'Secundaria' })).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: 'Avanzado' }));
    await fireEvent.press(screen.getByRole('radio', { name: '9.º grado' }));
    expect(screen.getByRole('radio', { name: 'Avanzado' })).toBeChecked();
  });

  it('M01-R05 shows the subject chips from the catalog', async () => {
    await setup();
    expect(await screen.findByRole('checkbox', { name: 'Matemáticas' })).toBeOnTheScreen();
  });

  it('M01-R05 hides the subjects section while there is no catalog', async () => {
    await setup(fakeApi({ listSubjects: jest.fn(async () => Promise.reject(new Error('404'))) }));
    expect(screen.queryByText('Materias')).toBeNull();
  });

  it('M01-R05 marks what is missing instead of sending an incomplete student', async () => {
    const { api } = await setup();
    await acceptConsents('su hijo o hija');
    await fireEvent.press(continueButton());
    expect(screen.getByRole('alert')).toHaveTextContent('Revise los datos marcados.');
    expect(screen.getByText('Escriba el nombre o apodo.')).toBeOnTheScreen();
    expect(screen.getByText('Elija un avatar.')).toBeOnTheScreen();
    expect(screen.getByText('Use de 4 a 6 números.')).toBeOnTheScreen();
    expect(api.createStudent).not.toHaveBeenCalled();
  });

  it('M01-R19 other screens reload the family students after adding one', async () => {
    const client = testQueryClient();
    client.setQueryData(studentsKey, []);
    const { onCreated } = await setup(fakeApi(), client);
    await fillRequired();
    await acceptConsents('Sofía');
    await fireEvent.press(continueButton());

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(client.getQueryState(studentsKey)?.isInvalidated).toBe(true);
  });

  it('M01-R05 creates the student with its consents and the PIN in one request', async () => {
    const { api, onCreated } = await setup();
    await screen.findByRole('checkbox', { name: 'Matemáticas' });
    await fillRequired();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Matemáticas' }));
    await fireEvent(
      within(screen.getByText('Más visual').parent!).getByRole('switch'),
      'valueChange',
      true,
    );
    await acceptConsents('Sofía');
    await fireEvent.press(continueButton());

    await waitFor(() =>
      expect(onCreated).toHaveBeenCalledWith({
        id: 'student-1',
        displayName: 'Sofía',
        avatar: 'avatar-05',
      }),
    );
    expect(api.createStudent).toHaveBeenCalledTimes(1);
    expect(api.createStudent).toHaveBeenCalledWith({
      displayName: 'Sofía',
      birthDate: '2016-06-14',
      grade: 4,
      level: 'primary',
      primaryLanguage: 'es',
      subjectIds: ['subject-math'],
      interests: ['soccer'],
      preferences: { moreExamples: false, moreVisual: true, shortSessions: false },
      avatar: 'avatar-05',
      consents: [
        { type: 'minor_profile', version: '1.1', granted: true },
        { type: 'ai_processing', version: '2.0', granted: true },
      ],
      pin: '2580',
    });
  });

  it('M01-R17 a network failure shows a calm message and keeps the form', async () => {
    const api = fakeApi({
      createStudent: jest.fn(async (): Promise<CreateStudentResult> => ({
        ok: false,
        error: 'offline',
      })),
    });
    const { onCreated } = await setup(api);
    await fillRequired();
    await acceptConsents('Sofía');
    await fireEvent.press(continueButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sin conexión. Revise su internet y vuelva a intentarlo.',
    );
    expect(screen.getByLabelText('Nombre o apodo')).toHaveDisplayValue('Sofía');
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('M01-R04 when the consents cannot be loaded it offers a retry and cannot continue', async () => {
    const api = fakeApi({
      getLegalDocuments: jest
        .fn<Promise<LegalDocument[]>, []>()
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue(DOCS),
    });
    await renderWithProviders(
      <AddStudent
        title="Nuevo estudiante"
        api={api}
        onCreated={jest.fn()}
        openDocument={jest.fn()}
      />,
    );
    expect(await screen.findByText('No pudimos cargar las autorizaciones.')).toBeOnTheScreen();
    expect(continueButton()).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Perfil de menor de edad')).toBeOnTheScreen();
  });
});
