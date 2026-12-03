import { Slot } from 'expo-router';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Text } from 'react-native';

import StudentBlocked from '@/app/student/blocked';
import Unlinked from '@/app/student/unlinked';
import type { AuthApi } from '@/features/auth/auth-api';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { i18n } from '@/lib/i18n';
import { fakeAuthApi } from '@/test/render';

import { reportBlockingError } from './blocking-errors';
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
    leaveDevice?: () => Promise<void>;
  },
) {
  const Layout = () => (
    <RouteGuard
      me={sources.me}
      deviceSecret={sources.deviceSecret}
      guardianUnlocked={sources.guardianUnlocked ?? (() => false)}
      leaveDevice={sources.leaveDevice ?? (async () => undefined)}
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
      'guardian/settings/consents': screenFor('consents'),
      'student/index': screenFor('student home'),
      'student/pick-profile': screenFor('pick profile'),
      'student/unlinked': Unlinked,
      'student/blocked': StudentBlocked,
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

describe('M01-R14 M01-R16 blocking API errors', () => {
  it('M01-AC09 a revoked device forgets its pairing, signs the guardian out and shows only the unlinked state', async () => {
    let paired = true;
    let session = true;
    const auth = fakeAuthApi({
      hasSession: jest.fn(async () => session),
      signOut: jest.fn(async () => {
        session = false;
      }),
    });
    const leaveDevice = jest.fn(async () => {
      paired = false;
    });
    await renderApp('/student/pick-profile', {
      auth,
      me: meReturning({ hasFamily: true, studentCount: 2 }),
      deviceSecret: async () => paired,
      leaveDevice,
    });
    await waitFor(() => expect(screen.getByText('pick profile')).toBeOnTheScreen());

    await act(async () => reportBlockingError({ code: 'DEVICE_REVOKED' }));

    expect(
      await screen.findByRole('header', {
        name: 'Este dispositivo ya no está vinculado a la familia.',
      }),
    ).toBeOnTheScreen();
    expect(screen).toHavePathname('/student/unlinked');
    expect(leaveDevice).toHaveBeenCalledTimes(1);
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('pick profile')).toBeNull();
    // Signed out: guardian mode needs a new sign-in, never just the revoked device.
    expect(screen.getByRole('button', { name: 'Entrar como encargado' })).toBeOnTheScreen();
  });

  it('M01-AC10 a student whose consent was revoked sees the friendly blocked state', async () => {
    await renderApp('/student', {
      auth: signedIn(),
      me: meReturning({ hasFamily: true, studentCount: 1 }),
      deviceSecret: async () => true,
    });
    await waitFor(() => expect(screen.getByText('student home')).toBeOnTheScreen());

    await act(async () =>
      reportBlockingError({ code: 'CONSENT_REQUIRED', consent: 'ai_processing', studentId: 's1' }),
    );

    expect(
      await screen.findByRole('header', {
        name: 'Pídele a tu encargado que revise Frankie TutorIA',
      }),
    ).toBeOnTheScreen();
    expect(screen).toHavePathname('/student/blocked');
    expect(screen.getByRole('button', { name: 'Cambiar de perfil' })).toBeOnTheScreen();
  });

  it('M01-AC10 the guardian is routed to the missing consent', async () => {
    await renderApp('/guardian', {
      auth: signedIn(),
      me: meReturning({ hasFamily: true, studentCount: 1 }),
      deviceSecret: noDevice,
    });
    await waitFor(() => expect(screen.getByText('guardian home')).toBeOnTheScreen());

    await act(async () =>
      reportBlockingError({ code: 'CONSENT_REQUIRED', consent: 'ai_processing', studentId: 's1' }),
    );

    await waitFor(() => expect(screen).toHavePathname('/guardian/settings/consents'));
    expect(screen).toHaveSearchParams({ consent: 'ai_processing', studentId: 's1' });
    expect(screen.getByText('consents')).toBeOnTheScreen();
  });
});
