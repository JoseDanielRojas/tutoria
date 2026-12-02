import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { fakeAuthApi, renderWithProviders } from '@/test/render';

import type { AuthResult } from './auth-api';
import { CallbackScreen } from './CallbackScreen';

describe('M01-R01 auth redirect callback', () => {
  it('M01-R01 exchanges the code once and leaves the auth flow', async () => {
    const api = fakeAuthApi();
    const onAuthenticated = jest.fn();
    await renderWithProviders(
      <CallbackScreen code="pkce-code" onAuthenticated={onAuthenticated} onRetry={jest.fn()} />,
      api,
    );
    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledTimes(1));
    expect(api.completeRedirect).toHaveBeenCalledTimes(1);
    expect(api.completeRedirect).toHaveBeenCalledWith('pkce-code');
  });

  it('M01-R01 an expired link shows a message and a way back', async () => {
    const api = fakeAuthApi({
      completeRedirect: jest.fn(async (): Promise<AuthResult> => ({
        ok: false,
        error: 'linkInvalid',
      })),
    });
    const onRetry = jest.fn();
    await renderWithProviders(
      <CallbackScreen code="old" onAuthenticated={jest.fn()} onRetry={onRetry} />,
      api,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El enlace no es válido o ya venció. Pida uno nuevo.',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Volver a iniciar sesión' }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('M01-R01 without a code it shows the error and does not call the API', async () => {
    const api = fakeAuthApi();
    await renderWithProviders(
      <CallbackScreen code={undefined} onAuthenticated={jest.fn()} onRetry={jest.fn()} />,
      api,
    );
    expect(screen.getByRole('alert')).toBeOnTheScreen();
    expect(api.completeRedirect).not.toHaveBeenCalled();
  });
});
