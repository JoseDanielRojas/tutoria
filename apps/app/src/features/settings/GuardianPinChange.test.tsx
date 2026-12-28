import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import type {
  ChangeGuardianPinResult,
  GuardianPinApi,
} from '@/features/student-mode/guardian-pin-api';
import { renderWithProviders } from '@/test/render';

import { GuardianPinChange } from './GuardianPinChange';

function fakeApi(result: ChangeGuardianPinResult = { ok: true }): jest.Mocked<GuardianPinApi> {
  return {
    verify: jest.fn(async (_request: { pin: string; deviceId: string }) => ({ ok: true as const })),
    reset: jest.fn(async (_pin: string) => ({ ok: true as const })),
    change: jest.fn(async (_request: { currentPin: string; pin: string }) => result),
  };
}

async function setup(api = fakeApi()) {
  const onForgot = jest.fn();
  await renderWithProviders(<GuardianPinChange api={api} onForgot={onForgot} />);
  return { api, onForgot };
}

async function fill(current: string, pin: string, confirm = pin) {
  await fireEvent.changeText(screen.getByLabelText('PIN actual'), current);
  await fireEvent.changeText(screen.getByLabelText('PIN'), pin);
  await fireEvent.changeText(screen.getByLabelText('Repita el PIN'), confirm);
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar PIN' }));
}

describe('M01-R15 Ajustes guardian PIN', () => {
  it('M01-R15 changes the guardian PIN with the current one and clears the fields', async () => {
    const { api } = await setup();

    await fill('1234', '9876');

    await waitFor(() =>
      expect(api.change).toHaveBeenCalledWith({ currentPin: '1234', pin: '9876' }),
    );
    expect(
      await screen.findByText(
        'Listo: su PIN cambió. Úselo la próxima vez que salga del modo estudiante.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('PIN actual')).toHaveDisplayValue('');
    expect(screen.getByLabelText('PIN')).toHaveDisplayValue('');
  });

  it('M01-R15 sends nothing until the current and the new PIN are valid', async () => {
    const { api } = await setup();

    await fill('12', '9876');
    expect(screen.getByText('Use de 4 a 6 números.')).toBeOnTheScreen();

    await fill('1234', '9876', '9875');
    expect(screen.getByText('Los dos PIN no coinciden.')).toBeOnTheScreen();

    expect(api.change).not.toHaveBeenCalled();
  });

  it('M01-R15 says how many tries are left after a wrong current PIN', async () => {
    await setup(fakeApi({ ok: false, error: 'pinIncorrect', attemptsRemaining: 2 }));

    await fill('1111', '9876');

    expect(await screen.findByText('PIN incorrecto. Le quedan 2 intentos.')).toBeOnTheScreen();
    // The current PIN is typed again; the new one stays.
    expect(screen.getByLabelText('PIN actual')).toHaveDisplayValue('');
    expect(screen.getByLabelText('PIN')).toHaveDisplayValue('9876');
  });

  it('M01-R15 explains the wait after too many tries and offers "Olvidé mi PIN"', async () => {
    const { onForgot } = await setup(
      fakeApi({ ok: false, error: 'pinLocked', retryAfterSeconds: 14 * 60 + 5 }),
    );

    await fill('1111', '9876');

    expect(
      await screen.findByText('Demasiados intentos. Espere 15 minutos o use «Olvidé mi PIN».'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Olvidé mi PIN' }));
    expect(onForgot).toHaveBeenCalledTimes(1);
  });

  it.each([
    [60 * 60, 'Demasiados intentos. Espere 1 hora o use «Olvidé mi PIN».'],
    [24 * 60 * 60, 'Demasiados intentos. Espere 24 horas o use «Olvidé mi PIN».'],
  ])('M01-R15 shows a wait of %i seconds in hours', async (retryAfterSeconds, message) => {
    await setup(fakeApi({ ok: false, error: 'pinLocked', retryAfterSeconds }));

    await fill('1111', '9876');

    expect(await screen.findByText(message)).toBeOnTheScreen();
  });
  it('M01-R17 explains when the PIN cannot be saved', async () => {
    await setup(fakeApi({ ok: false, error: 'offline' }));

    await fill('1234', '9876');

    expect(
      await screen.findByText('Sin conexión. Revise su internet y vuelva a intentarlo.'),
    ).toBeOnTheScreen();
  });
});
