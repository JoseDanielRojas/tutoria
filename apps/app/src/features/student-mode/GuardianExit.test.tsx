import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import type { DevicePairing, DevicePairingStore } from './device-secret';
import { GuardianExit } from './GuardianExit';
import type {
  ChangeGuardianPinResult,
  GuardianPinApi,
  ResetGuardianPinResult,
  VerifyGuardianPinResult,
} from './guardian-pin-api';
import type { ReauthIntentStore, ReauthReason } from './reauth-intent';
import type { StudentSession, StudentSessionStore } from './student-session';

const PAIRING: DevicePairing = { deviceId: 'device-1', deviceSecret: 's'.repeat(40) };

function fakeApi(): jest.Mocked<GuardianPinApi> {
  return {
    verify: jest.fn<Promise<VerifyGuardianPinResult>, [{ pin: string; deviceId: string }]>(
      async () => ({ ok: true }),
    ),
    reset: jest.fn<Promise<ResetGuardianPinResult>, [string]>(async () => ({ ok: true })),
    change: jest.fn<Promise<ChangeGuardianPinResult>, [{ currentPin: string; pin: string }]>(
      async () => ({ ok: true }),
    ),
  };
}

function fakeStores() {
  const pairing: jest.Mocked<DevicePairingStore> = {
    save: jest.fn<Promise<void>, [DevicePairing]>(async () => undefined),
    load: jest.fn(async () => PAIRING),
    clear: jest.fn<Promise<void>, []>(async () => undefined),
  };
  const sessions: jest.Mocked<StudentSessionStore> = {
    load: jest.fn<Promise<StudentSession | null>, []>(async () => null),
    save: jest.fn<Promise<void>, [StudentSession]>(async () => undefined),
    clear: jest.fn<Promise<void>, []>(async () => undefined),
  };
  const intents: jest.Mocked<ReauthIntentStore> = {
    mark: jest.fn<Promise<void>, [ReauthReason]>(async () => undefined),
    peek: jest.fn(async () => null),
    take: jest.fn(async () => null),
    clear: jest.fn<Promise<void>, []>(async () => undefined),
  };
  return { pairing, sessions, intents };
}

async function setup(api = fakeApi(), stores = fakeStores()) {
  const callbacks = {
    onUnlocked: jest.fn(),
    onReauth: jest.fn(),
    onDeviceRevoked: jest.fn(),
    onCancel: jest.fn(),
    unlock: jest.fn(),
  };
  await renderWithProviders(
    <GuardianExit
      api={api}
      pairingStore={stores.pairing}
      sessionStore={stores.sessions}
      intents={stores.intents}
      {...callbacks}
    />,
  );
  return { api, ...stores, ...callbacks };
}

async function enter(pin: string) {
  for (const digit of pin) await fireEvent.press(screen.getByRole('button', { name: digit }));
  await fireEvent.press(screen.getByRole('button', { name: 'Entrar' }));
}

describe('M01-R13 exit student mode with the guardian PIN', () => {
  it('M01-R13 asks for the guardian PIN', async () => {
    await setup();
    expect(screen.getByRole('header')).toHaveTextContent('PIN de encargado');
    expect(
      screen.getByText('Ingrese su PIN de encargado para salir del modo estudiante.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Olvidé mi PIN' })).toBeOnTheScreen();
  });

  it('M01-AC08 the right PIN unlocks guardian mode, keeps the pairing and signs the student out', async () => {
    const { api, pairing, sessions, unlock, onUnlocked } = await setup();
    await enter('4821');
    await waitFor(() => expect(onUnlocked).toHaveBeenCalledTimes(1));
    expect(api.verify).toHaveBeenCalledWith({ pin: '4821', deviceId: 'device-1' });
    expect(sessions.clear).toHaveBeenCalledTimes(1);
    expect(unlock.mock.invocationCallOrder[0]).toBeLessThan(
      onUnlocked.mock.invocationCallOrder[0]!,
    );
    expect(pairing.clear).not.toHaveBeenCalled();
  });

  it('M01-AC08 a wrong PIN shows the attempts left and clears the pad', async () => {
    const api = fakeApi();
    api.verify.mockResolvedValueOnce({ ok: false, error: 'pinIncorrect', attemptsRemaining: 3 });
    const { unlock, onUnlocked } = await setup(api);
    await enter('1111');
    expect(await screen.findByText('PIN incorrecto. Le quedan 3 intentos.')).toBeOnTheScreen();
    expect(screen.getByLabelText('0 números escritos')).toBeOnTheScreen();
    expect(unlock).not.toHaveBeenCalled();
    expect(onUnlocked).not.toHaveBeenCalled();
  });

  it('M01-AC08 the last attempt reads in the singular', async () => {
    const api = fakeApi();
    api.verify.mockResolvedValueOnce({ ok: false, error: 'pinIncorrect', attemptsRemaining: 1 });
    await setup(api);
    await enter('1111');
    expect(await screen.findByText('PIN incorrecto. Le queda 1 intento.')).toBeOnTheScreen();
  });

  it('M01-AC08 PIN_LOCKED (the 5th wrong attempt) requires a full sign-in', async () => {
    const api = fakeApi();
    api.verify.mockResolvedValueOnce({ ok: false, error: 'pinLocked' });
    const { intents, onReauth, unlock } = await setup(api);
    await enter('1111');
    await waitFor(() => expect(onReauth).toHaveBeenCalledWith('locked'));
    expect(intents.mark).toHaveBeenCalledWith('locked');
    expect(intents.mark.mock.invocationCallOrder[0]).toBeLessThan(
      onReauth.mock.invocationCallOrder[0]!,
    );
    expect(unlock).not.toHaveBeenCalled();
  });

  it('M01-R13 "Olvidé mi PIN" leads to the full sign-in without checking a PIN', async () => {
    const { api, intents, onReauth } = await setup();
    await fireEvent.press(screen.getByRole('button', { name: 'Olvidé mi PIN' }));
    await waitFor(() => expect(onReauth).toHaveBeenCalledWith('forgot'));
    expect(intents.mark).toHaveBeenCalledWith('forgot');
    expect(api.verify).not.toHaveBeenCalled();
  });

  it('M01-R13 an expired guardian session asks for a sign-in instead of a wrong-PIN message', async () => {
    const api = fakeApi();
    api.verify.mockResolvedValueOnce({ ok: false, error: 'sessionExpired' });
    const { onReauth } = await setup(api);
    await enter('4821');
    await waitFor(() => expect(onReauth).toHaveBeenCalledWith('session'));
  });

  it('M01-R14 DEVICE_REVOKED clears the device secret and leaves', async () => {
    const api = fakeApi();
    api.verify.mockResolvedValueOnce({ ok: false, error: 'deviceRevoked' });
    const { pairing, onDeviceRevoked, unlock } = await setup(api);
    await enter('4821');
    await waitFor(() => expect(onDeviceRevoked).toHaveBeenCalledTimes(1));
    expect(pairing.clear).toHaveBeenCalledTimes(1);
    expect(unlock).not.toHaveBeenCalled();
  });

  it('M01-R13 offline keeps the guardian on the pad with a retry message', async () => {
    const api = fakeApi();
    api.verify.mockResolvedValueOnce({ ok: false, error: 'offline' });
    await setup(api);
    await enter('4821');
    expect(
      await screen.findByText('Sin conexión. Revise su internet y vuelva a intentarlo.'),
    ).toBeOnTheScreen();
  });

  it('M01-R13 "Volver" goes back to the profile picker', async () => {
    const { onCancel } = await setup();
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
