import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { fakeAuthApi, renderWithProviders } from '@/test/render';

import type { AuthResult, SignUpResult } from './auth-api';
import { AuthScreen } from './AuthScreen';

async function setup(mode: 'signIn' | 'signUp', api = fakeAuthApi()) {
  const onAuthenticated = jest.fn();
  await renderWithProviders(
    <AuthScreen
      mode={mode}
      onAuthenticated={onAuthenticated}
      onSwitchMode={jest.fn()}
      onBack={jest.fn()}
    />,
    api,
  );
  return { api, onAuthenticated };
}

const email = () => screen.getByLabelText('Correo electrónico');
const password = () => screen.getByLabelText('Contraseña');
const button = (name: string) => screen.getByRole('button', { name });

describe('M01-R01 guardian sign-in and sign-up', () => {
  it('M01-R01 offers Google, Apple, email + password and a magic link', async () => {
    await setup('signIn');
    expect(screen.getByRole('header')).toHaveTextContent('Iniciar sesión');
    for (const name of [
      'Continuar con Google',
      'Continuar con Apple',
      'Entrar',
      'Enviarme un enlace para entrar',
    ]) {
      expect(button(name)).toBeOnTheScreen();
    }
  });

  it('M01-R01 validates the email and password before calling the API', async () => {
    const { api } = await setup('signIn');
    await fireEvent.press(button('Entrar'));
    expect(await screen.findByText('Escriba un correo electrónico válido.')).toBeOnTheScreen();
    expect(screen.getByText('Escriba su contraseña.')).toBeOnTheScreen();
    expect(api.signInWithPassword).not.toHaveBeenCalled();
  });

  it('M01-R01 signs in with email and password and leaves the auth flow', async () => {
    const { api, onAuthenticated } = await setup('signIn');
    await fireEvent.changeText(email(), 'ana@example.com');
    await fireEvent.changeText(password(), 'secreta123');
    await fireEvent.press(button('Entrar'));
    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledTimes(1));
    expect(api.signInWithPassword).toHaveBeenCalledWith('ana@example.com', 'secreta123');
  });

  it('M01-R17 shows a calm Spanish message for wrong credentials', async () => {
    const api = fakeAuthApi({
      signInWithPassword: jest.fn(async (): Promise<AuthResult> => ({
        ok: false,
        error: 'invalidCredentials',
      })),
    });
    const { onAuthenticated } = await setup('signIn', api);
    await fireEvent.changeText(email(), 'ana@example.com');
    await fireEvent.changeText(password(), 'mala');
    await fireEvent.press(button('Entrar'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El correo o la contraseña no son correctos.',
    );
    expect(onAuthenticated).not.toHaveBeenCalled();
  });

  it('M01-R01 sign-up asks for at least 8 characters', async () => {
    const { api } = await setup('signUp');
    expect(screen.getByText('Mínimo 8 caracteres')).toBeOnTheScreen();
    await fireEvent.changeText(email(), 'ana@example.com');
    await fireEvent.changeText(password(), 'corta');
    await fireEvent.press(button('Crear cuenta'));
    expect(
      await screen.findByText('La contraseña debe tener al menos 8 caracteres.'),
    ).toBeOnTheScreen();
    expect(api.signUp).not.toHaveBeenCalled();
  });

  it('M01-R01 sign-up that needs email confirmation shows the check-email state', async () => {
    const api = fakeAuthApi({
      signUp: jest.fn(async (): Promise<SignUpResult> => ({ ok: 'confirmEmail' })),
    });
    const { onAuthenticated } = await setup('signUp', api);
    await fireEvent.changeText(email(), 'ana@example.com');
    await fireEvent.changeText(password(), 'secreta123');
    await fireEvent.press(button('Crear cuenta'));
    expect(await screen.findByText('Revise su correo')).toBeOnTheScreen();
    expect(
      screen.getByText('Le enviamos un enlace para confirmar su cuenta a ana@example.com.'),
    ).toBeOnTheScreen();
    expect(onAuthenticated).not.toHaveBeenCalled();
  });

  it('M01-R01 sends a magic link and says where it went', async () => {
    const { api } = await setup('signIn');
    await fireEvent.changeText(email(), 'ana@example.com');
    await fireEvent.press(button('Enviarme un enlace para entrar'));
    expect(await screen.findByText('Revise su correo')).toBeOnTheScreen();
    expect(api.sendMagicLink).toHaveBeenCalledWith('ana@example.com');
  });

  it('M01-R01 a cancelled provider sign-in stays on the screen without an error', async () => {
    const api = fakeAuthApi({
      signInWithProvider: jest.fn(async (): Promise<AuthResult> => ({ ok: 'cancelled' })),
    });
    const { onAuthenticated } = await setup('signIn', api);
    await fireEvent.press(button('Continuar con Google'));
    await waitFor(() => expect(api.signInWithProvider).toHaveBeenCalledWith('google'));
    await waitFor(() => expect(button('Continuar con Google')).toBeEnabled());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onAuthenticated).not.toHaveBeenCalled();
  });

  it('M01-R01 disables every action while one is running', async () => {
    let finish: (value: AuthResult) => void = () => undefined;
    const api = fakeAuthApi({
      signInWithProvider: jest.fn(
        () =>
          new Promise<AuthResult>((resolve) => {
            finish = resolve;
          }),
      ),
    });
    await setup('signIn', api);
    await fireEvent.press(button('Continuar con Apple'));
    await waitFor(() => expect(button('Entrar')).toBeDisabled());
    expect(button('Continuar con Apple')).toBeBusy();
    finish({ ok: 'cancelled' });
    await waitFor(() => expect(button('Entrar')).toBeEnabled());
  });
});

describe('M01-R13 sign-in again from the exit flow', () => {
  it('M01-R13 shows the reason, every sign-in method and no sign-up switch', async () => {
    await renderWithProviders(
      <AuthScreen
        mode="signIn"
        intro={{ title: 'Demasiados intentos', body: 'Inicie sesión con su cuenta.' }}
        onAuthenticated={jest.fn()}
        onBack={jest.fn()}
      />,
      fakeAuthApi(),
    );
    expect(screen.getByRole('header')).toHaveTextContent('Demasiados intentos');
    expect(screen.getByText('Inicie sesión con su cuenta.')).toBeOnTheScreen();
    for (const name of [
      'Continuar con Google',
      'Continuar con Apple',
      'Entrar',
      'Enviarme un enlace para entrar',
    ]) {
      expect(button(name)).toBeOnTheScreen();
    }
    expect(screen.queryByRole('button', { name: /Crear una/ })).toBeNull();
  });
});
