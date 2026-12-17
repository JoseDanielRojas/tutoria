import type { RiveFrankieProps } from './RiveFrankie.types';

/**
 * SPIKE: iOS and Android need `@rive-app/react-native` and a development build (spec PR #74,
 * open question 7). Until then the native app keeps the placeholder avatar.
 */
export const riveFrankieAvailable = false;

export function RiveFrankie(_props: RiveFrankieProps) {
  return null;
}
