import { render, screen } from '@testing-library/react-native';
import { I18nextProvider } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { guardianNav, guardianSettings, studentNav } from '@/components/nav/nav-items';
import { i18n } from '@/lib/i18n';

import { PlaceholderScreen } from './PlaceholderScreen';

function renderWithProviders(ui: React.ReactElement) {
  // RNTL 14: render is async.
  return render(
    <I18nextProvider i18n={i18n}>
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 375, height: 812 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        {ui}
      </SafeAreaProvider>
    </I18nextProvider>,
  );
}

describe('FE-X-04 / FE-NAV-01 / FE-NAV-03 app shell', () => {
  it('FE-X-04 renders the screen title from i18n (es-CR) as a header', async () => {
    await renderWithProviders(<PlaceholderScreen titleKey="nav.student.today" />);
    expect(screen.getByRole('header')).toHaveTextContent('Hoy');
  });

  it('FE-NAV-03 student has four destinations with Spanish labels', () => {
    expect(studentNav.map((n) => i18n.t(n.labelKey))).toEqual([
      'Hoy',
      'Materias',
      'Plan',
      'Logros',
    ]);
  });

  it('FE-NAV-01 guardian has five tabs plus Ajustes outside the tab bar (max 5 native tabs)', () => {
    expect(guardianNav).toHaveLength(5);
    expect(guardianNav.map((n) => i18n.t(n.labelKey))).toEqual([
      'Inicio',
      'Calendario',
      'Material',
      'Plan',
      'Reportes',
    ]);
    expect(i18n.t(guardianSettings.labelKey)).toBe('Ajustes');
  });

  it('FE-X-04 every nav label key resolves (no raw keys shown)', () => {
    for (const item of [...studentNav, ...guardianNav, guardianSettings]) {
      expect(i18n.t(item.labelKey)).not.toBe(item.labelKey);
    }
  });
});
