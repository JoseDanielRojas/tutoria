import { Platform, type ViewStyle } from 'react-native';

import { colors } from './tokens';

/**
 * Night theme effects (X01 design, "Night theme", 2026-12-15): React Native's own `boxShadow` and
 * background gradients, no extra dependency. Web reads `backgroundImage`; iOS and Android read
 * `experimental_backgroundImage`.
 */
const gradient = (value: string): ViewStyle =>
  (Platform.OS === 'web'
    ? { backgroundImage: value }
    : { experimental_backgroundImage: value }) as ViewStyle;

/** The night sky behind every full screen: a violet glow from the top with a cyan edge. */
export const nightSky: ViewStyle = {
  backgroundColor: colors.ground,
  ...gradient(
    'radial-gradient(120% 60% at 50% -8%, rgba(98, 84, 232, 0.42) 0%, rgba(76, 201, 240, 0.16) 40%, rgba(4, 7, 20, 0) 72%)',
  ),
};

/** Cards at rest: graphite depth, a hairline and a soft shadow. */
export const card: ViewStyle = {
  ...gradient(`linear-gradient(180deg, #252938 0%, ${colors['surface-1']} 100%)`),
  borderWidth: 1,
  borderColor: 'rgba(249, 249, 249, 0.08)',
  boxShadow: '0 12px 20px -12px rgba(0, 0, 0, 0.75)',
};

/** A card or cover pointed at, focused or pressed: a white ring that lifts it. */
export const lift = (scale = 1.02): ViewStyle => ({
  boxShadow:
    '0 0 0 2px rgba(249, 249, 249, 0.85), 0 26px 30px -10px rgba(0, 0, 0, 0.69), 0 16px 10px -10px rgba(0, 0, 0, 0.73)',
  transform: [{ scale }],
});

/** The one primary action per view: lit violet with a thin cyan lower edge. */
export const primaryGlow: ViewStyle = {
  ...gradient('linear-gradient(180deg, #7466ff 0%, #5a4be0 100%)'),
  boxShadow:
    'inset 0 1px 0 rgba(255, 255, 255, 0.18), inset 0 -2px 0 rgba(76, 201, 240, 0.35), 0 10px 28px -8px rgba(98, 84, 232, 0.75)',
};

/** Edge-docked chrome (the web tab bar): glass over the night sky. */
export const glassBar: ViewStyle = {
  backgroundColor: 'rgba(4, 7, 20, 0.72)',
  borderTopWidth: 1,
  borderTopColor: 'rgba(249, 249, 249, 0.08)',
  ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(14px)' } as ViewStyle) : {}),
};
