import { Slot } from 'expo-router';
import { renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Text } from 'react-native';

import type { AuthApi } from '@/features/auth/auth-api';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { i18n } from '@/lib/i18n';
import { fakeAuthApi } from '@/test/render';

import type { MeApi } from './me-api';
import type { GuardianSnapshot } from './resolve-route';
import { RouteGuard } from './RouteGuard';

function screenFor(name: string) {
  function Screen() {
    return <Text>{name}</Text>;
  }
  return Screen;
}

/** Renders a small route tree under the real guard. Fakes are created once per test. */
async function renderApp(
  initialUrl: string,
  sources: {
    auth: AuthApi;
    me: MeApi;
    deviceSecret: () => Promise<boolean>;
    guardianUnlocked?: () => boolean;
  },
) {
  const Layout = () => (
    <RouteGuard
      me={sources.me}
      deviceSecret={sources.deviceSecret}
      guardianUnlocked={sources.guardianUnlocked ?? (() => false)}
    >
      <Slot />
    </RouteGuard>
  );
  const wrapper = ({ children }: { children: ReactNode }) => (
    <I18nextProvider i18n={i18n}>
      <AuthProvider api={sources.auth}>{children}</AuthProvider>
    </I18nextProvider>
  );
  return renderRouter(
    {
      _layout: Layout,
      index: () => null,
      welcome: screenFor('welcome'),
      'sign-in': screenFor('sign-in'),
      'onboarding/family': screenFor('family step'),
      'onboarding/student': screenFor('student step'),
      'guardian/index': screenFor('guardian home'),
      'student/pick-profile': screenFor('pick profile'),
    },
    { initialUrl, wrapper },
  );
}

const meReturning = (snapshot: GuardianSnapshot): MeApi => ({
  getGuardianMe: jest.fn(async () => snapshot),
});
const signedIn = () => fakeAuthApi({ hasSession: jest.fn(async () => true) });
const noDevice = async () => false;

describe('M01-R03 root route guard', () => {
  it('M01-AC02 a guardian who reopens the app after creating the family resumes at the student step', async () => {
    await renderApp('/', {
      auth: signedIn(),
      me: meReturning({ hasFamily: true, studentCount: 0 }),
      deviceSecret: noDevice,
    });
    await waitFor(() => expect(screen).toHavePathname('/onboarding/student'));
    expect(screen.getByText('student step')).toBeOnTheScreen();
  });

  it('M01-R03 a guardian without a family is sent to the family step, even from a deep link', async () => {
    await renderApp('/guardian', {
      auth: signedIn(),
      me: meReturning({ hasFamily: false, studentCount: 0 }),
      deviceSecret: noDevice,
    });
    await waitFor(() => expect(screen).toHavePathname('/onboarding/family'));
  });

  it('M01-R03 a signed-out user on a guardian link lands on welcome', async () => {
    await renderApp('/guardian', {
      auth: fakeAuthApi(),
      me: meReturning({ hasFamily: true, studentCount: 1 }),
      deviceSecret: noDevice,
    });
    await waitFor(() => expect(screen).toHavePathname('/welcome'));
  });

  it('M01-R14 a device in student mode opens on the profile picker, never the guardian area', async () => {
    const auth = signedIn();
    await renderApp('/guardian', {
      auth,
      me: meReturning({ hasFamily: true, studentCount: 1 }),
      deviceSecret: async () => true,
    });
    await waitFor(() => expect(screen).toHavePathname('/student/pick-profile'));
    expect(auth.hasSession).not.toHaveBeenCalled();
  });

  it('M01-AC08 a paired device unlocked with the guardian PIN opens the guardian area', async () => {
    await renderApp('/guardian', {
      auth: signedIn(),
      me: meReturning({ hasFamily: true, studentCount: 1 }),
      deviceSecret: async () => true,
      guardianUnlocked: () => true,
    });
    await waitFor(() => expect(screen.getByText('guardian home')).toBeOnTheScreen());
    expect(screen).toHavePathname('/guardian');
  });

  it('M01-R03 signing in re-runs the guard and leaves the auth screens', async () => {
    let notify: (signedIn: boolean) => void = () => undefined;
    let session = false;
    const auth = fakeAuthApi({
      hasSession: jest.fn(async () => session),
      onSessionChange: jest.fn((listener: (signedIn: boolean) => void) => {
        notify = listener;
        return () => undefined;
      }),
    });
    await renderApp('/sign-in', {
      auth,
      me: meReturning({ hasFamily: true, studentCount: 2 }),
      deviceSecret: noDevice,
    });
    await waitFor(() => expect(screen.getByText('sign-in')).toBeOnTheScreen());
    session = true;
    notify(true);
    await waitFor(() => expect(screen).toHavePathname('/guardian'));
  });

  it('M01-R03 when GET /v1/me fails it offers a retry instead of guessing a step', async () => {
    const me: MeApi = { getGuardianMe: jest.fn(async () => Promise.reject(new Error('offline'))) };
    await renderApp('/', { auth: signedIn(), me, deviceSecret: noDevice });
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeOnTheScreen();
  });
});
