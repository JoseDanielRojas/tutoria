import { Text, View } from 'react-native';

/* eslint-disable i18next/no-literal-string -- brand wordmark, never translated ("IA" always capitalized). */
/**
 * "Frankie TutorIA": Frankie (the tutor's name) on top, "TutorIA" below, so it fits the 88px web
 * rail. Read as one name by screen readers.
 */
export function Wordmark({ size = 'row' }: { size?: 'row' | 'hero' }) {
  const hero = size === 'hero';
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="Frankie TutorIA">
      <Text className={`font-display text-text ${hero ? 'text-hero' : 'text-row'}`}>Frankie</Text>
      <Text className={`font-display text-text ${hero ? 'text-title' : 'text-secondary'}`}>
        Tutor<Text className="text-accent">IA</Text>
      </Text>
    </View>
  );
}
/* eslint-enable i18next/no-literal-string */
