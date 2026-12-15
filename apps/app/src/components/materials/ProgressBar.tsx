import { View } from 'react-native';

/** Overall upload progress (M03-R07): a mint bar with its value for screen readers. */
export function ProgressBar({ percent, label }: { percent: number; label: string }) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      className="h-[10px] overflow-hidden rounded-full bg-surface-3"
    >
      <View className="h-full rounded-full bg-progress" style={{ width: `${percent}%` }} />
    </View>
  );
}
