import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import type { ChecklistVisibilityStore } from '@/features/setup/checklist-visibility';
import type { Student } from '@/features/students/students-api';
import { renderWithProviders } from '@/test/render';

import { SettingsHome } from './SettingsHome';

const fakeStore = (): jest.Mocked<ChecklistVisibilityStore> => ({
  isHidden: jest.fn(async () => true),
  setHidden: jest.fn(async (_hidden: boolean) => undefined),
});

const sofia: Student = {
  id: 's1',
  displayName: 'Sofía',
  birthDate: '2016-06-14',
  grade: 4,
  level: 'primary',
  schoolId: null,
  schoolName: null,
  primaryLanguage: 'es',
  interests: ['soccer'],
  interestOther: null,
  preferences: { moreExamples: false, moreVisual: false, shortSessions: false },
  avatar: 'avatar-05',
  subjectIds: [],
  hasPin: true,
};

const studentsApi = (list: Student[] = [sofia]) => ({ listStudents: jest.fn(async () => list) });

describe('M01-R15 Ajustes home', () => {
  it('M01-R15 lists the students, and each one opens its edit screen', async () => {
    const onNavigate = jest.fn();
    await renderWithProviders(
      <SettingsHome onNavigate={onNavigate} store={fakeStore()} api={studentsApi()} />,
    );

    expect(screen.getByRole('header', { name: 'Estudiantes' })).toBeOnTheScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Sofía' }));

    expect(onNavigate).toHaveBeenCalledWith({
      pathname: '/guardian/settings/students/[id]',
      params: { id: 's1' },
    });
    expect(screen.getByText('4.º grado')).toBeOnTheScreen();
  });

  it('M01-R17 offers a retry when the students cannot load', async () => {
    const listStudents = jest
      .fn<Promise<Student[]>, []>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([sofia]);
    await renderWithProviders(
      <SettingsHome onNavigate={jest.fn()} store={fakeStore()} api={{ listStudents }} />,
    );

    await fireEvent.press(await screen.findByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByRole('button', { name: 'Sofía' })).toBeOnTheScreen();
  });

  it('M01-R15 M01-R19 opens add student, devices and consents', async () => {
    const onNavigate = jest.fn();
    await renderWithProviders(
      <SettingsHome onNavigate={onNavigate} store={fakeStore()} api={studentsApi([])} />,
    );

    expect(screen.getByRole('header', { name: 'Ajustes' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Agregar estudiante' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Dispositivos' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Autorizaciones' }));

    expect(onNavigate.mock.calls).toEqual([
      ['/guardian/students/new'],
      ['/guardian/settings/devices'],
      ['/guardian/settings/consents'],
    ]);
  });

  it('M01-R15 opens the guardian PIN change', async () => {
    const onNavigate = jest.fn();
    await renderWithProviders(
      <SettingsHome onNavigate={onNavigate} store={fakeStore()} api={studentsApi([])} />,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'PIN de encargado' }));

    expect(onNavigate).toHaveBeenCalledWith('/guardian/settings/guardian-pin');
  });

  it('M01-R07 "Configuración inicial" shows the checklist on the home again', async () => {
    const onNavigate = jest.fn();
    const store = fakeStore();
    await renderWithProviders(
      <SettingsHome onNavigate={onNavigate} store={store} api={studentsApi([])} />,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Configuración inicial' }));

    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('/guardian'));
    expect(store.setHidden).toHaveBeenCalledWith(false);
  });
});
