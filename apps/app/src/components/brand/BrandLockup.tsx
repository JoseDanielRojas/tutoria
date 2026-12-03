import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { brandLockup, fontFamily } from '@/theme/tokens';

// The brand lockup is never translated.
const FRANKIE = 'FRANKIE';
const TUTORIA = 'TUTORIA';

// Fixed pixel sizes: a logo does not follow the level type ramp (X01-R04).
const SIZES = {
  // The 88 px web rail.
  compact: { frankie: 15, tutoria: 15, spacing: 0.5, swoosh: { height: 5, stroke: 2 } },
  // Welcome and other brand moments.
  hero: { frankie: 46, tutoria: 42, spacing: 1, swoosh: { height: 12, stroke: 5 } },
} as const;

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
 * - FRANKIE above, TUTORIA below as one word, both in capitals, set in the UI face at 800 and leaning
 *   forward like the deck logo;
 * - TUTORIA takes the brand gradient one letter at a time and ends in mint on "IA";
 * - a mint swoosh underlines TUTORIA.
 *
 * Screen readers hear the product name once.
 */
export function BrandLockup({ size = 'compact', variant = 'color', monoColor }: BrandLockupProps) {
  const { t } = useTranslation();
  const s = SIZES[size];
  const mono = variant === 'mono' ? (monoColor ?? brandLockup.frankie) : null;
  const line = (fontSize: number) => ({
    fontFamily: fontFamily.display,
    fontSize,
    lineHeight: Math.round(fontSize * 1.08),
    letterSpacing: s.spacing,
    includeFontPadding: false,
  });

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={t('app.name')}
      testID="brand-lockup"
      className="items-start self-start"
      style={{ transform: [{ skewX: '-8deg' }] }}
    >
      <Text style={[line(s.frankie), { color: mono ?? brandLockup.frankie }]}>{FRANKIE}</Text>
      <Text style={line(s.tutoria)}>
        {TUTORIA.split('').map((letter, i) => (
          <Text key={i} style={{ color: mono ?? brandLockup.tutoria[i] }}>
            {letter}
          </Text>
        ))}
      </Text>
      {/* A bottom border with large radii draws a curve that thins out at both ends. */}
      <View
        testID="brand-lockup-swoosh"
        style={{
          alignSelf: 'flex-end',
          width: '86%',
          height: s.swoosh.height,
          marginTop: -s.swoosh.height / 3,
          borderBottomWidth: s.swoosh.stroke,
          borderColor: mono ?? brandLockup.swoosh,
          borderBottomLeftRadius: 999,
          borderBottomRightRadius: 999,
          transform: [{ rotate: '-3deg' }],
        }}
      />
    </View>
  );
}
