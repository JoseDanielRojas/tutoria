import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import type {
  ChangeGuardianPinResult,
  GuardianPinApi,
  ResetGuardianPinResult,
  VerifyGuardianPinResult,
} from './guardian-pin-api';
import { GuardianPinReset } from './GuardianPinReset';
import type { ReauthIntentStore, ReauthReason } from './reauth-intent';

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

function fakeIntents(): jest.Mocked<ReauthIntentStore> {
  return {
    mark: jest.fn<Promise<void>, [ReauthReason]>(async () => undefined),
    peek: jest.fn(async () => null),
    take: jest.fn(async () => null),
    clear: jest.fn<Promise<void>, []>(async () => undefined),
  };
}

async function setup(api = fakeApi(), intents = fakeIntents()) {
  const onDone = jest.fn();
  const onReauth = jest.fn();
  await renderWithProviders(
    <GuardianPinReset api={api} intents={intents} onDone={onDone} onReauth={onReauth} />,
  );
  return { api, intents, onDone, onReauth };
}

async function typePins(pin: string, confirm: string) {
  await fireEvent.changeText(screen.getByLabelText('PIN'), pin);
  await fireEvent.changeText(screen.getByLabelText('Repita el PIN'), confirm);
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar PIN' }));
}

describe('M01-R13 new guardian PIN after the full sign-in', () => {
  it('M01-AC08 saves the new PIN without the old one and goes home', async () => {
    const { api, onDone } = await setup();
    await typePins('7350', '7350');
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(api.reset).toHaveBeenCalledWith('7350');
  });

  it('M01-R13 checks the PIN format and the match before calling the API', async () => {
    const { api } = await setup();
    await typePins('12', '12');
    expect(screen.getByText('Use de 4 a 6 números.')).toBeOnTheScreen();
    await typePins('7350', '7351');
    expect(api.reset).not.toHaveBeenCalled();
  });

  it('M01-R13 RECENT_AUTH_REQUIRED sends the guardian to sign in again', async () => {
    const api = fakeApi();
    api.reset.mockResolvedValueOnce({ ok: false, error: 'recentAuthRequired' });
    const { intents, onReauth, onDone } = await setup(api);
    await typePins('7350', '7350');
    await waitFor(() => expect(onReauth).toHaveBeenCalledWith('recentAuth'));
    expect(intents.mark).toHaveBeenCalledWith('recentAuth');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('M01-R13 offline keeps the screen with a retry message', async () => {
    const api = fakeApi();
    api.reset.mockResolvedValueOnce({ ok: false, error: 'offline' });
    const { onDone } = await setup(api);
    await typePins('7350', '7350');
    expect(
      await screen.findByText('Sin conexión. Revise su internet y vuelva a intentarlo.'),
    ).toBeOnTheScreen();
    expect(onDone).not.toHaveBeenCalled();
  });
});
