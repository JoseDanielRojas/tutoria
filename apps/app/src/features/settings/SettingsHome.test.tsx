import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import type { ChecklistVisibilityStore } from '@/features/setup/checklist-visibility';
import { renderWithProviders } from '@/test/render';

import { SettingsHome } from './SettingsHome';

const fakeStore = (): jest.Mocked<ChecklistVisibilityStore> => ({
  isHidden: jest.fn(async () => true),
  setHidden: jest.fn(async (_hidden: boolean) => undefined),
});

describe('M01-R15 Ajustes home', () => {
  it('M01-R15 M01-R19 opens add student, devices and consents', async () => {
    const onNavigate = jest.fn();
    await renderWithProviders(<SettingsHome onNavigate={onNavigate} store={fakeStore()} />);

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

  it('M01-R07 "Configuración inicial" shows the checklist on the home again', async () => {
    const onNavigate = jest.fn();
    const store = fakeStore();
    await renderWithProviders(<SettingsHome onNavigate={onNavigate} store={store} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Configuración inicial' }));

    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('/guardian'));
    expect(store.setHidden).toHaveBeenCalledWith(false);
  });
});
