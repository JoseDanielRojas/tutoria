import { useTranslation } from 'react-i18next';
import { Platform, Text, View, type ViewStyle } from 'react-native';

import { brandGradient, brandLockup, fontFamily } from '@/theme/tokens';

// The brand lockup is never translated.
const FRANKIE = 'FRANKIE';
const TUTOR = 'TUTOR';
const IA = 'IA';

// Fixed pixel sizes: a logo does not follow the level type ramp (X01-R04). FRANKIE leads; TUTORIA
// sits under it, about 0.6 of its size, as in the typographic concept.
const SIZES = {
  // The 88 px web rail.
  compact: { frankie: 16, tutoria: 10.5, spacing: 0.2, stroke: 2, gap: 3 },
  // Welcome and other brand moments.
  hero: { frankie: 52, tutoria: 32, spacing: 0.5, stroke: 5, gap: 6 },
} as const;

/**
 * The brand accent stroke under the lockup: `brandGradient` (violet, cyan, mint) left to right.
 * Web reads `backgroundImage`; iOS and Android read `experimental_backgroundImage`.
 */
const gradientCss = `linear-gradient(${brandGradient.angle}deg, ${brandGradient.stops
  .map(({ color, at }) => `${color} ${Math.round(at * 100)}%`)
  .join(', ')})`;
const accentStroke = (
  Platform.OS === 'web'
    ? { backgroundImage: gradientCss }
    : { experimental_backgroundImage: gradientCss }
) as ViewStyle;

export interface BrandLockupProps {
  size?: keyof typeof SIZES;
  /** `mono`: every part in one color (the monochrome variant). */
  variant?: 'color' | 'mono';
  /** The color of the `mono` variant. */
  monoColor?: string;
}

/**
 * The brand lockup "FRANKIE TUTORIA" (X01-R01), interim until the final SVG logotype (design
 * deliverable D1):
 * - FRANKIE in violet, large, with TUTORIA centered under it as one word;
 * - both in capitals, set upright in the UI face at 800;
 * - TUTOR in white and "IA" in mint;
 * - underlined by the brand accent stroke, as wide as the lockup. The letters stay flat colors;
 *   the mono variant draws the stroke in its one color.
 *
 * Screen readers hear the product name once.
 */
export function BrandLockup({ size = 'compact', variant = 'color', monoColor }: BrandLockupProps) {
  const { t } = useTranslation();
  const s = SIZES[size];
  const mono = variant === 'mono' ? (monoColor ?? brandLockup.tutor) : null;
  const line = (fontSize: number) => ({
    fontFamily: fontFamily.display,
    fontSize,
    lineHeight: Math.round(fontSize * 1.05),
    letterSpacing: s.spacing,
    includeFontPadding: false,
  });

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={t('app.name')}
      testID="brand-lockup"
      className="items-center self-start"
    >
      <Text style={[line(s.frankie), { color: mono ?? brandLockup.frankie }]}>{FRANKIE}</Text>
      <Text style={line(s.tutoria)}>
        <Text style={{ color: mono ?? brandLockup.tutor }}>{TUTOR}</Text>
        <Text style={{ color: mono ?? brandLockup.ia }}>{IA}</Text>
      </Text>
      <View
        testID="brand-lockup-stroke"
        style={[
          { alignSelf: 'stretch', height: s.stroke, marginTop: s.gap, borderRadius: s.stroke },
          mono
            ? { backgroundColor: mono }
            : [{ backgroundColor: brandLockup.frankie }, accentStroke],
        ]}
      />
    </View>
  );
}
