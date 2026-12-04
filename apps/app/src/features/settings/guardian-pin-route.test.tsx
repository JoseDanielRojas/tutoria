import { renderRouter, screen } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import GuardianPinSettings from '@/app/guardian/settings/guardian-pin';
import { i18n } from '@/lib/i18n';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function Providers({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider initialMetrics={metrics}>
      <I18nextProvider i18n={i18n}>{children}</I18nextProvider>
    </SafeAreaProvider>
  );
}

const render = (initialUrl: string) =>
  renderRouter(
    {
      'guardian/settings/guardian-pin': () => (
        <Providers>
          <GuardianPinSettings />
        </Providers>
      ),
    },
    { initialUrl },
  );

describe('M01-R15 M01-R13 guardian PIN route', () => {
  it('M01-R15 asks for the current PIN when opened from Ajustes', async () => {
    await render('/guardian/settings/guardian-pin');

    expect(await screen.findByLabelText('PIN actual')).toBeOnTheScreen();
  });

  it('M01-R13 sets a new PIN without the current one after the exit flow sign-in', async () => {
    await render('/guardian/settings/guardian-pin?mode=reset');

    expect(
      await screen.findByRole('header', { name: 'Cree un PIN de encargado nuevo' }),
    ).toBeOnTheScreen();
    expect(screen.queryByLabelText('PIN actual')).toBeNull();
  });
});
