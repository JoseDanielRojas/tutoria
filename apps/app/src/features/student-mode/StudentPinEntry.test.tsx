import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import type { DevicePairing, DevicePairingStore } from './device-secret';
import type { StudentDeviceApi } from './student-device-api';
import type { StudentSession, StudentSessionStore } from './student-session';
import { StudentPinEntry } from './StudentPinEntry';

const PAIRING: DevicePairing = { deviceId: 'device-1', deviceSecret: 's'.repeat(40) };
const SOFIA = { id: 'student-1', displayName: 'Sofía', avatar: 'avatar-05' as const };
const SESSION: StudentSession = {
  studentId: 'student-1',
  accessToken: 'a'.repeat(40),
  accessTokenExpiresAt: '2026-12-03T15:15:00.000Z',
  refreshToken: 'r'.repeat(40),
  refreshTokenExpiresAt: '2027-01-02T15:00:00.000Z',
};

function fakeApi(overrides: Partial<StudentDeviceApi> = {}): jest.Mocked<StudentDeviceApi> {
  return {
    listStudents: jest.fn(async () => ({ ok: true as const, students: [SOFIA] })),
    startSession: jest.fn(async () => ({ ok: true as const, session: SESSION })),
    ...overrides,
  } as jest.Mocked<StudentDeviceApi>;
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
  return { pairing, sessions };
}

async function setup(api = fakeApi(), stores = fakeStores()) {
  const onSignedIn = jest.fn();
  const onDeviceRevoked = jest.fn();
  const onBack = jest.fn();
  const speak = jest.fn();
  await renderWithProviders(
    <StudentPinEntry
      student={SOFIA}
      api={api}
      pairingStore={stores.pairing}
      sessionStore={stores.sessions}
      speak={speak}
      onSignedIn={onSignedIn}
      onDeviceRevoked={onDeviceRevoked}
      onBack={onBack}
    />,
  );
  return { api, ...stores, onSignedIn, onDeviceRevoked, onBack, speak };
}

async function enter(pin: string) {
  for (const digit of pin) await fireEvent.press(screen.getByRole('button', { name: digit }));
  await fireEvent.press(screen.getByRole('button', { name: 'Entrar' }));
}

describe('M01-R11 M01-R12 student PIN entry', () => {
  it('M01-R11 shows the chosen student and the instruction', async () => {
    await setup();
    expect(screen.getByRole('header')).toHaveTextContent('Hola, Sofía');
    expect(screen.getByText('Escribe tu PIN y toca Entrar.')).toBeOnTheScreen();
    expect(screen.getByRole('image', { name: 'Avatar 5 de Sofía' })).toBeOnTheScreen();
  });

  it('M01-AC07 the right PIN starts a student session and opens their home', async () => {
    const { api, sessions, onSignedIn } = await setup();
    await enter('2580');
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledTimes(1));
    expect(api.startSession).toHaveBeenCalledWith({
      pairing: PAIRING,
      studentId: 'student-1',
      pin: '2580',
    });
    expect(sessions.save).toHaveBeenCalledWith(SESSION);
    expect(sessions.save.mock.invocationCallOrder[0]).toBeLessThan(
      onSignedIn.mock.invocationCallOrder[0]!,
    );
  });

  it('M01-AC07 PIN_INCORRECT shows a calm retry with no attempt count and clears the pad', async () => {
    const api = fakeApi();
    api.startSession.mockResolvedValueOnce({ ok: false, error: 'pinIncorrect' });
    const { onSignedIn, onDeviceRevoked, pairing } = await setup(api);
    await enter('1111');
    expect(await screen.findByText('Ese no es tu PIN. Intenta otra vez.')).toBeOnTheScreen();
    expect(screen.queryByText(/intento/i)).toBeNull();
    expect(screen.getByLabelText('0 números escritos')).toBeOnTheScreen();
    expect(onSignedIn).not.toHaveBeenCalled();
    expect(onDeviceRevoked).not.toHaveBeenCalled();
    expect(pairing.clear).not.toHaveBeenCalled();

    await enter('2580');
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledTimes(1));
  });

  it('M01-AC07 PIN_LOCKED shows the wait time in minutes', async () => {
    const api = fakeApi();
    api.startSession.mockResolvedValueOnce({
      ok: false,
      error: 'pinLocked',
      retryAfterSeconds: 840,
    });
    await setup(api);
    await enter('1111');
    expect(await screen.findByText('Espera 14 minutos y vuelve a intentar.')).toBeOnTheScreen();
  });

  it('M01-R12 a lockout under a minute still reads as one minute', async () => {
    const api = fakeApi();
    api.startSession.mockResolvedValueOnce({
      ok: false,
      error: 'pinLocked',
      retryAfterSeconds: 20,
    });
    await setup(api);
    await enter('1111');
    expect(await screen.findByText('Espera 1 minuto y vuelve a intentar.')).toBeOnTheScreen();
  });

  it.each([
    [59 * 60, 'Espera 59 minutos y vuelve a intentar.'],
    [59 * 60 + 1, 'Espera 1 hora o pídele a tu encargado que te ponga un PIN nuevo.'],
    [60 * 60, 'Espera 1 hora o pídele a tu encargado que te ponga un PIN nuevo.'],
    [60 * 60 + 1, 'Espera 2 horas o pídele a tu encargado que te ponga un PIN nuevo.'],
    [24 * 60 * 60, 'Espera 24 horas o pídele a tu encargado que te ponga un PIN nuevo.'],
  ])('M01-R12 a lockout of %i seconds reads as "%s"', async (retryAfterSeconds, message) => {
    const api = fakeApi();
    api.startSession.mockResolvedValueOnce({ ok: false, error: 'pinLocked', retryAfterSeconds });
    await setup(api);
    await enter('1111');
    expect(await screen.findByText(message)).toBeOnTheScreen();
  });
  it('M01-R14 DEVICE_REVOKED clears the device secret and leaves', async () => {
    const api = fakeApi();
    api.startSession.mockResolvedValueOnce({ ok: false, error: 'deviceRevoked' });
    const { pairing, onDeviceRevoked, sessions } = await setup(api);
    await enter('2580');
    await waitFor(() => expect(onDeviceRevoked).toHaveBeenCalledTimes(1));
    expect(pairing.clear).toHaveBeenCalledTimes(1);
    expect(sessions.save).not.toHaveBeenCalled();
  });

  it('M01-R12 a student without a PIN is asked to see their guardian', async () => {
    const api = fakeApi();
    api.startSession.mockResolvedValueOnce({ ok: false, error: 'studentPinMissing' });
    await setup(api);
    await enter('2580');
    expect(await screen.findByText('Pídele a tu encargado que te ponga un PIN.')).toBeOnTheScreen();
  });

  it('M01-R17 offline keeps the student on the pad with a retry message', async () => {
    const api = fakeApi();
    api.startSession.mockResolvedValueOnce({ ok: false, error: 'offline' });
    await setup(api);
    await enter('2580');
    expect(
      await screen.findByText('Parece que no hay internet. Intenta otra vez.'),
    ).toBeOnTheScreen();
  });

  it('M01-R12 "Escuchar" reads the instruction aloud', async () => {
    const { speak } = await setup();
    await fireEvent.press(screen.getByRole('button', { name: 'Escuchar' }));
    expect(speak).toHaveBeenCalledWith('Hola, Sofía. Escribe tu PIN y toca Entrar.', 'es-CR');
  });

  it('M01-R11 "Cambiar de perfil" goes back to the picker', async () => {
    const { onBack, api } = await setup();
    await fireEvent.press(screen.getByRole('button', { name: 'Cambiar de perfil' }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(api.startSession).not.toHaveBeenCalled();
  });
});
