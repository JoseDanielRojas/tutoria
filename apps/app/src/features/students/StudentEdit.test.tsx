import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { materialKeys } from '@/features/materials/materials-api';
import { renderWithProviders, testQueryClient } from '@/test/render';

import { studentsKey } from './family-students';
import { StudentEdit } from './StudentEdit';
import type { Student, StudentSettingsApi } from './students-api';

// The native date picker has no JS implementation in Jest: a stand-in that exposes its props.
jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const Picker = (props: { testID?: string }) => <View testID={props.testID} {...props} />;
  return { __esModule: true, default: Picker, DateTimePickerAndroid: { open: jest.fn() } };
});

const sofia: Student = {
  id: 's1',
  displayName: 'Sofía',
  birthDate: '2016-06-14',
  grade: 4,
  level: 'primary',
  schoolId: null,
  schoolName: 'Escuela Los Ángeles',
  primaryLanguage: 'es',
  interests: ['soccer'],
  interestOther: null,
  preferences: { moreExamples: false, moreVisual: false, shortSessions: false },
  avatar: 'avatar-05',
  subjectIds: [],
  hasPin: true,
};

function fakeApi(overrides: Partial<StudentSettingsApi> = {}): jest.Mocked<StudentSettingsApi> {
  return {
    search: jest.fn(async () => []),
    listStudents: jest.fn(async () => [sofia]),
    getStudent: jest.fn(async () => sofia),
    listSubjects: jest.fn(async () => []),
    updateStudent: jest.fn(async () => ({ ok: true as const })),
    setStudentPin: jest.fn(async () => ({ ok: true as const })),
    ...overrides,
  } as jest.Mocked<StudentSettingsApi>;
}

async function setup(api = fakeApi(), client = testQueryClient()) {
  await renderWithProviders(<StudentEdit studentId="s1" api={api} />, undefined, client);
  await screen.findByRole('header', { name: 'Sofía' });
  return api;
}

const typePin = async (pin: string, confirm = pin) => {
  await fireEvent.changeText(screen.getByLabelText('PIN'), pin);
  await fireEvent.changeText(screen.getByLabelText('Repita el PIN'), confirm);
};

/** The app's cache after visiting Material: the family's students and each one's subjects. */
function visitedCache() {
  const client = testQueryClient();
  client.setQueryData(studentsKey, []);
  client.setQueryData(materialKeys.subjects('s1'), []);
  client.setQueryData(materialKeys.subjects('s2'), []);
  const isStale = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated;
  return { client, isStale };
}

describe('M01-R15 Ajustes student edit', () => {
  it('M01-R15 shows the saved student in the form and saves the changes', async () => {
    const api = await setup();

    expect(screen.getByDisplayValue('Sofía')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByDisplayValue('Sofía'), 'Sofi');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() =>
      expect(api.updateStudent).toHaveBeenCalledWith(
        's1',
        expect.objectContaining({
          displayName: 'Sofi',
          schoolId: null,
          schoolName: 'Escuela Los Ángeles',
        }),
      ),
    );
    expect(await screen.findByText('Cambios guardados.')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Sofi' })).toBeOnTheScreen();
    expect(api.setStudentPin).not.toHaveBeenCalled();
  });

  it('M01-R15 M03-R09 other screens reload the student after saving', async () => {
    const { client, isStale } = visitedCache();
    await setup(fakeApi(), client);

    await fireEvent.press(screen.getByRole('button', { name: 'Guardar cambios' }));
    await screen.findByText('Cambios guardados.');

    expect(isStale(studentsKey)).toBe(true);
    expect(isStale(materialKeys.subjects('s1'))).toBe(true);
    expect(isStale(materialKeys.subjects('s2'))).toBe(false);
  });

  it('M01-R15 keeps what other screens loaded when saving fails', async () => {
    const { client, isStale } = visitedCache();
    const updateStudent = jest.fn(async () => ({ ok: false as const, error: 'offline' as const }));
    await setup(fakeApi({ updateStudent }), client);

    await fireEvent.press(screen.getByRole('button', { name: 'Guardar cambios' }));
    await screen.findByText('Sin conexión. Revise su internet y vuelva a intentarlo.');

    expect(isStale(studentsKey)).toBe(false);
    expect(isStale(materialKeys.subjects('s1'))).toBe(false);
  });

  it('M01-R15 does not save an incomplete form', async () => {
    const api = await setup();

    await fireEvent.changeText(screen.getByDisplayValue('Sofía'), '  ');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Revise los datos marcados.')).toBeOnTheScreen();
    expect(api.updateStudent).not.toHaveBeenCalled();
  });

  it('M01-R15 changes the student PIN on its own and clears it afterwards', async () => {
    const api = await setup();

    await typePin('2580');
    await fireEvent.press(screen.getByRole('button', { name: 'Cambiar PIN' }));

    await waitFor(() => expect(api.setStudentPin).toHaveBeenCalledWith('s1', '2580'));
    expect(await screen.findByText('Listo: el PIN de Sofía cambió.')).toBeOnTheScreen();
    expect(screen.getByLabelText('PIN')).toHaveDisplayValue('');
    expect(api.updateStudent).not.toHaveBeenCalled();
  });

  it('M01-R15 does not send a PIN that does not match', async () => {
    const api = await setup();

    await typePin('2580', '2581');
    await fireEvent.press(screen.getByRole('button', { name: 'Cambiar PIN' }));

    expect(await screen.findByText(/no coinciden/i)).toBeOnTheScreen();
    expect(api.setStudentPin).not.toHaveBeenCalled();
  });

  it('M01-R17 explains when the PIN cannot be saved', async () => {
    await setup(
      fakeApi({
        setStudentPin: jest.fn(async () => ({ ok: false as const, error: 'offline' as const })),
      }),
    );

    await typePin('2580');
    await fireEvent.press(screen.getByRole('button', { name: 'Cambiar PIN' }));

    expect(
      await screen.findByText('Sin conexión. Revise su internet y vuelva a intentarlo.'),
    ).toBeOnTheScreen();
  });

  it('M01-R17 says so when the student is no longer in the family', async () => {
    await renderWithProviders(
      <StudentEdit studentId="gone" api={fakeApi({ getStudent: jest.fn(async () => null) })} />,
    );

    expect(await screen.findByText('Este estudiante ya no está en su familia.')).toBeOnTheScreen();
  });
});
