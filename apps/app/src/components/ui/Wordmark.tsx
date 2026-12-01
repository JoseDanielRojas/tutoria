import { Text } from 'react-native';

/* eslint-disable i18next/no-literal-string -- brand wordmark, never translated ("IA" always capitalized). */
export function Wordmark({ size = 'row' }: { size?: 'row' | 'hero' }) {
  return (
    <Text
      accessibilityLabel="TutorIA"
      className={`font-display text-text ${size === 'hero' ? 'text-hero' : 'text-row'}`}
    >
      Tutor<Text className="text-accent">IA</Text>
    </Text>
  );
}
/* eslint-enable i18next/no-literal-string */
