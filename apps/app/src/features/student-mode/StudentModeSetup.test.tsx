import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import type { DevicePairing, DevicePairingStore } from './device-secret';
import type { StudentModeApi } from './student-mode-api';
import { StudentModeSetup } from './StudentModeSetup';

const SECRET = 's'.repeat(40);

function fakeApi(overrides: Partial<StudentModeApi> = {}): jest.Mocked<StudentModeApi> {
  return {
    hasGuardianPin: jest.fn(async () => false),
    setGuardianPin: jest.fn(async () => ({ ok: true as const })),
    pairDevice: jest.fn(async () => ({
      ok: true as const,
      deviceId: 'device-1',
      deviceSecret: SECRET,
    })),
    ...overrides,
  } as jest.Mocked<StudentModeApi>;
}

function fakeStore(): jest.Mocked<DevicePairingStore> {
  return {
    save: jest.fn<Promise<void>, [DevicePairing]>(async () => undefined),
    load: jest.fn(async () => null),
    clear: jest.fn<Promise<void>, []>(async () => undefined),
  };
}

async function setup(api = fakeApi(), store = fakeStore()) {
  const onPaired = jest.fn();
  const onCancel = jest.fn();
  await renderWithProviders(
    <StudentModeSetup
      api={api}
      store={store}
      platform="ios"
      defaultDeviceName="iPhone 15"
      onPaired={onPaired}
      onCancel={onCancel}
    />,
  );
  await waitFor(() => expect(api.hasGuardianPin).toHaveBeenCalled());
  return { api, store, onPaired, onCancel };
}

const startButton = () => screen.getByRole('button', { name: 'Activar modo estudiante' });

async function typePin(pin: string, confirm = pin) {
  await fireEvent.changeText(screen.getByLabelText('PIN'), pin);
  await fireEvent.changeText(screen.getByLabelText('Repita el PIN'), confirm);
}

describe('M01-R09 M01-R10 student mode setup', () => {
  it('M01-R09 asks for a new guardian PIN, twice, the first time', async () => {
    await setup();
    expect(await screen.findByText('Su PIN de encargado')).toBeOnTheScreen();
    expect(
      screen.getByText('Para que solo usted pueda salir del modo estudiante. De 4 a 6 números.'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Repita el PIN')).toBeOnTheScreen();
  });

  it('M01-R09 does not pair until the two PINs match', async () => {
    const { api } = await setup();
    await screen.findByText('Su PIN de encargado');
    await typePin('2580', '2581');
    await fireEvent.press(startButton());
    expect(await screen.findByText('Los dos PIN no coinciden.')).toBeOnTheScreen();
    expect(api.setGuardianPin).not.toHaveBeenCalled();
    expect(api.pairDevice).not.toHaveBeenCalled();
  });

  it('M01-AC06 sets the PIN, pairs the device and stores the secret only in secure storage', async () => {
    const { api, store, onPaired } = await setup();
    await screen.findByText('Su PIN de encargado');
    await typePin('2580');
    await fireEvent.press(startButton());

    await waitFor(() => expect(onPaired).toHaveBeenCalledTimes(1));
    expect(api.setGuardianPin).toHaveBeenCalledWith('2580');
    expect(api.pairDevice).toHaveBeenCalledWith({ name: 'iPhone 15', platform: 'ios' });
    expect(store.save).toHaveBeenCalledWith({ deviceId: 'device-1', deviceSecret: SECRET });
    // The PIN is set before pairing (BE-AUTH-04 needs it), and nothing secret goes back up.
    expect(api.setGuardianPin.mock.invocationCallOrder[0]).toBeLessThan(
      api.pairDevice.mock.invocationCallOrder[0]!,
    );
    expect(onPaired).toHaveBeenCalledWith();
    expect(screen.queryByText(SECRET)).toBeNull();
  });

  it('M01-R10 skips the PIN when the guardian already has one', async () => {
    const api = fakeApi({ hasGuardianPin: jest.fn(async () => true) });
    const { onPaired } = await setup(api);
    expect(await screen.findByLabelText('Nombre de este dispositivo')).toBeOnTheScreen();
    expect(screen.queryByText('Su PIN de encargado')).toBeNull();
    await fireEvent.press(startButton());
    await waitFor(() => expect(onPaired).toHaveBeenCalledTimes(1));
    expect(api.setGuardianPin).not.toHaveBeenCalled();
  });

  it('M01-R10 lets the guardian rename the device and requires a name', async () => {
    const api = fakeApi({ hasGuardianPin: jest.fn(async () => true) });
    await setup(api);
    const name = await screen.findByLabelText('Nombre de este dispositivo');
    await fireEvent.changeText(name, '   ');
    await fireEvent.press(startButton());
    expect(await screen.findByText('Escriba un nombre para este dispositivo.')).toBeOnTheScreen();
    expect(api.pairDevice).not.toHaveBeenCalled();

    await fireEvent.changeText(name, '  Tablet de la sala ');
    await fireEvent.press(startButton());
    await waitFor(() =>
      expect(api.pairDevice).toHaveBeenCalledWith({ name: 'Tablet de la sala', platform: 'ios' }),
    );
  });

  it('M01-R17 a failed pairing keeps the new PIN, so a retry does not set it again', async () => {
    const api = fakeApi();
    api.pairDevice.mockResolvedValueOnce({ ok: false, error: 'offline' });
    const { onPaired, store } = await setup(api);
    await screen.findByText('Su PIN de encargado');
    await typePin('2580');
    await fireEvent.press(startButton());
    expect(
      await screen.findByText('Sin conexión. Revise su internet y vuelva a intentarlo.'),
    ).toBeOnTheScreen();
    expect(store.save).not.toHaveBeenCalled();
    expect(screen.queryByText('Su PIN de encargado')).toBeNull();

    await fireEvent.press(startButton());
    await waitFor(() => expect(onPaired).toHaveBeenCalledTimes(1));
    expect(api.setGuardianPin).toHaveBeenCalledTimes(1);
  });

  it('M01-R09 asks for the PIN again when the API says it is missing', async () => {
    const api = fakeApi({ hasGuardianPin: jest.fn(async () => true) });
    api.pairDevice.mockResolvedValueOnce({ ok: false, error: 'pinMissing' });
    await setup(api);
    await fireEvent.press(await screen.findByRole('button', { name: 'Activar modo estudiante' }));
    expect(await screen.findByText('Primero cree su PIN de encargado.')).toBeOnTheScreen();
    expect(screen.getByText('Su PIN de encargado')).toBeOnTheScreen();
  });

  it('M01-R17 a PIN status error offers a retry', async () => {
    const api = fakeApi();
    api.hasGuardianPin.mockRejectedValueOnce(new Error('offline'));
    await setup(api);
    expect(await screen.findByText('No pudimos preparar el modo estudiante.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Su PIN de encargado')).toBeOnTheScreen();
  });

  it('M01-R10 "Ahora no" leaves without pairing', async () => {
    const { api, onCancel } = await setup();
    await fireEvent.press(await screen.findByRole('button', { name: 'Ahora no' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(api.pairDevice).not.toHaveBeenCalled();
  });
});
