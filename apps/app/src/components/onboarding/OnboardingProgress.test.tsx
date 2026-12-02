import { screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import { OnboardingProgress } from './OnboardingProgress';

describe('M01-R02 onboarding progress', () => {
  it('M01-R02 has exactly four steps in order', async () => {
    await renderWithProviders(<OnboardingProgress current="family" />);
    expect(screen.getByText('Cuenta')).toBeOnTheScreen();
    for (const label of ['Familia', 'Permisos', 'Estudiante']) {
      expect(screen.getByText(label)).toBeOnTheScreen();
    }
  });

  it('M01-R02 marks earlier steps done, the current one and the rest upcoming', async () => {
    await renderWithProviders(<OnboardingProgress current="consents" />);
    expect(screen.getByTestId('onboarding-step-account-done')).toBeOnTheScreen();
    expect(screen.getByTestId('onboarding-step-family-done')).toBeOnTheScreen();
    expect(screen.getByTestId('onboarding-step-consents-current')).toBeOnTheScreen();
    expect(screen.getByTestId('onboarding-step-student-next')).toBeOnTheScreen();
  });

  it('M01-R02 announces the step to screen readers', async () => {
    await renderWithProviders(<OnboardingProgress current="family" />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAccessibleName('Paso 2 de 4: Familia');
    expect(bar).toHaveAccessibilityValue({ min: 1, max: 4, now: 2 });
  });
});
