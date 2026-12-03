import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import type { ChecklistVisibilityStore } from './checklist-visibility';
import { GuardianSetup } from './GuardianSetup';
import type { SetupApi, SetupStatus } from './setup-api';

const HALF_DONE: SetupStatus = {
  availability: true,
  calendar: false,
  studentMode: false,
  notifications: false,
};

function fakeApi(
  statuses: SetupStatus[],
  overrides: Partial<SetupApi> = {},
): jest.Mocked<SetupApi> {
  let call = 0;
  return {
    getStatus: jest.fn(async () => {
      const next = statuses[Math.min(call, statuses.length - 1)];
      call += 1;
      if (!next) throw new Error('no status');
      return next;
    }),
    enableNotifications: jest.fn(async () => 'enabled' as const),
    ...overrides,
  } as jest.Mocked<SetupApi>;
}

function fakeStore(hidden = false): jest.Mocked<ChecklistVisibilityStore> {
  let current = hidden;
  return {
    isHidden: jest.fn(async () => current),
    setHidden: jest.fn(async (value: boolean) => {
      current = value;
    }),
  };
}

async function setup({
  api = fakeApi([HALF_DONE]),
  store = fakeStore(),
}: { api?: jest.Mocked<SetupApi>; store?: jest.Mocked<ChecklistVisibilityStore> } = {}) {
  const onNavigate = jest.fn();
  const view = await renderWithProviders(
    <GuardianSetup api={api} store={store} onNavigate={onNavigate} refreshKey={0} />,
  );
  return { api, store, onNavigate, view };
}

const panel = () => screen.findByRole('header', { name: 'Completa la configuración' });

describe('M01-R07 M01-R08 setup checklist on the guardian home', () => {
  it('M01-AC04 shows the four items with their states and the count', async () => {
    await setup();
    await panel();
    expect(screen.getByText('1 de 4 listo')).toBeOnTheScreen();
    expect(screen.getByLabelText('Horario de estudio, Listo')).toBeOnTheScreen();
    expect(screen.getByLabelText('Calendario escolar, Pronto')).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Modo estudiante en un dispositivo, Pendiente' }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Notificaciones, Pendiente' })).toBeOnTheScreen();
  });

  it('M01-R07 a pending item opens its flow', async () => {
    const { onNavigate } = await setup();
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Modo estudiante en un dispositivo, Pendiente' }),
    );
    expect(onNavigate).toHaveBeenCalledWith('/student/setup-guardian-pin');
  });

  it('M01-R07 the calendar item does nothing until M02 ships', async () => {
    const { onNavigate } = await setup();
    await panel();
    expect(screen.queryByRole('button', { name: /Calendario escolar/ })).toBeNull();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('M01-R08 never asks for notifications until the guardian presses the item', async () => {
    const api = fakeApi([HALF_DONE, { ...HALF_DONE, notifications: true }]);
    await setup({ api });
    await panel();
    expect(api.enableNotifications).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Notificaciones, Pendiente' }));
    expect(api.enableNotifications).toHaveBeenCalledTimes(1);
    // M01-AC04: the item updates in place, without a reload.
    expect(await screen.findByLabelText('Notificaciones, Listo')).toBeOnTheScreen();
    expect(screen.getByText('2 de 4 listo')).toBeOnTheScreen();
  });

  it('M01-R08 a declined permission leaves the item pending with a calm message', async () => {
    const api = fakeApi([HALF_DONE], {
      enableNotifications: jest.fn(async () => 'denied' as const),
    });
    await setup({ api });
    await fireEvent.press(await screen.findByRole('button', { name: 'Notificaciones, Pendiente' }));
    expect(
      await screen.findByText(
        'Las notificaciones siguen apagadas. Puede activarlas en los ajustes del teléfono.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Notificaciones, Pendiente' })).toBeOnTheScreen();
  });

  it('M01-AC04 reloads the states when the home gets focus again', async () => {
    const api = fakeApi([HALF_DONE, { ...HALF_DONE, studentMode: true }]);
    const { store, onNavigate, view } = await setup({ api });
    await panel();
    await view.rerender(
      <GuardianSetup api={api} store={store} onNavigate={onNavigate} refreshKey={1} />,
    );
    expect(
      await screen.findByLabelText('Modo estudiante en un dispositivo, Listo'),
    ).toBeOnTheScreen();
  });

  it('M01-R07 "Ocultar" hides the checklist and remembers it', async () => {
    const { store } = await setup();
    const header = await panel();
    await fireEvent.press(within(header.parent!.parent!).getByRole('button', { name: 'Ocultar' }));
    await waitFor(() => expect(store.setHidden).toHaveBeenCalledWith(true));
    expect(screen.queryByText('Completa la configuración')).toBeNull();
  });

  it('M01-R07 stays hidden after "Ocultar" on a later visit', async () => {
    const { api } = await setup({ store: fakeStore(true) });
    await waitFor(() => expect(api.getStatus).toHaveBeenCalled());
    expect(screen.queryByText('Completa la configuración')).toBeNull();
  });

  it('M01-R07 disappears once nothing is pending', async () => {
    const api = fakeApi([
      { availability: true, calendar: false, studentMode: true, notifications: true },
    ]);
    await setup({ api });
    await waitFor(() => expect(api.getStatus).toHaveBeenCalled());
    expect(screen.queryByText('Completa la configuración')).toBeNull();
  });

  it('M01-R17 a load error shows a calm message with a retry', async () => {
    const api = fakeApi([HALF_DONE]);
    api.getStatus.mockRejectedValueOnce(new Error('offline'));
    await setup({ api });
    expect(await screen.findByText('No pudimos cargar la configuración.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('1 de 4 listo')).toBeOnTheScreen();
  });
});
