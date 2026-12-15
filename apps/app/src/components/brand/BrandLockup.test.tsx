import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { renderWithProviders } from '@/test/render';
import { brandLockup, colors } from '@/theme/tokens';

import { BrandLockup } from './BrandLockup';

const colorOf = (text: string) =>
  StyleSheet.flatten(screen.getByText(text, { includeHiddenElements: true }).props.style)?.color;

describe('X01-R01 BrandLockup', () => {
  it('X01-AC02 exposes one accessible name, the product name', async () => {
    await renderWithProviders(<BrandLockup />);
    const lockup = screen.getByRole('image');
    expect(lockup).toHaveAccessibleName('Frankie TutorIA');
    expect(screen.getAllByRole('image')).toHaveLength(1);
  });

  it('X01-AC02 shows FRANKIE and TUTORIA in capitals, TUTORIA as one word', async () => {
    await renderWithProviders(<BrandLockup size="hero" />);
    const lockup = screen.getByTestId('brand-lockup');
    expect(lockup).toHaveTextContent('FRANKIETUTORIA', { exact: true });
  });

  it('X01-AC02 sets FRANKIE in violet, TUTOR in white and IA in mint', async () => {
    await renderWithProviders(<BrandLockup />);
    expect(colorOf('FRANKIE')).toBe(colors.primary);
    expect(colorOf('TUTOR')).toBe(colors.text);
    expect(colorOf('IA')).toBe(colors.progress);
    expect([brandLockup.frankie, brandLockup.tutor, brandLockup.ia]).toEqual([
      colors.primary,
      colors.text,
      colors.progress,
    ]);
  });

  it('X01-R01 the monochrome variant uses one color everywhere', async () => {
    await renderWithProviders(<BrandLockup variant="mono" monoColor="#ffffff" />);
    for (const part of ['FRANKIE', 'TUTOR', 'IA']) expect(colorOf(part)).toBe('#ffffff');
    const stroke = StyleSheet.flatten(
      screen.getByTestId('brand-lockup-stroke', { includeHiddenElements: true }).props.style,
    );
    expect(stroke.backgroundColor).toBe('#ffffff');
    expect(JSON.stringify(stroke)).not.toContain('gradient');
  });

  it('X01-R01 underlines the lockup with the brand gradient, wider and thicker on the hero', async () => {
    const strokeOf = () =>
      StyleSheet.flatten(
        screen.getByTestId('brand-lockup-stroke', { includeHiddenElements: true }).props.style,
      );
    await renderWithProviders(<BrandLockup size="hero" />);
    const hero = strokeOf();
    expect(hero).toMatchObject({ alignSelf: 'stretch', height: 5 });
    const gradient = JSON.stringify(hero);
    expect(gradient).toContain('linear-gradient(100deg, #6254e8 0%');
    expect(gradient).toContain('#38d9b5 100%');

    await renderWithProviders(<BrandLockup />);
    expect(strokeOf()).toMatchObject({ height: 2 });
  });
});
