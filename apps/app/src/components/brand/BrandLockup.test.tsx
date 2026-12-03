import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { renderWithProviders } from '@/test/render';
import { brandLockup } from '@/theme/tokens';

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

  it('X01-AC02 colors TUTORIA along the gradient and ends in mint on IA', async () => {
    await renderWithProviders(<BrandLockup />);
    expect(colorOf('FRANKIE')).toBe(brandLockup.frankie);
    const letters = screen.getAllByText(/^[TUORIA]$/, { includeHiddenElements: true });
    const colors = letters.map((l) => StyleSheet.flatten(l.props.style)?.color);
    expect(colors).toEqual([...brandLockup.tutoria]);
    expect(colors.slice(-2)).toEqual([brandLockup.swoosh, brandLockup.swoosh]);
    expect(colors[0]).not.toBe(brandLockup.swoosh);
  });

  it('X01-R01 the monochrome variant uses one color everywhere', async () => {
    await renderWithProviders(<BrandLockup variant="mono" monoColor="#ffffff" />);
    expect(colorOf('FRANKIE')).toBe('#ffffff');
    const letters = screen.getAllByText(/^[TUORIA]$/, { includeHiddenElements: true });
    for (const l of letters) expect(StyleSheet.flatten(l.props.style)?.color).toBe('#ffffff');
    const swoosh = screen.getByTestId('brand-lockup-swoosh', { includeHiddenElements: true });
    expect(StyleSheet.flatten(swoosh.props.style)?.borderColor).toBe('#ffffff');
  });
});
