import { Text, View } from 'react-native';

/**
 * A calm inline message (errors, confirmations). Raised Navy panel with Paper White text: no
 * error red in this system, and text is never dimmed (DESIGN.md).
 */
export function Notice({ message, tone = 'info' }: { message: string; tone?: 'info' | 'error' }) {
  return (
    <View
      accessible
      accessibilityRole={tone === 'error' ? 'alert' : 'text'}
      accessibilityLiveRegion="polite"
      className="rounded-control bg-surface-2 p-s3"
    >
      <Text className="font-sans text-body text-text">{message}</Text>
    </View>
  );
}
