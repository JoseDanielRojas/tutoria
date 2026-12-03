import { SymbolView } from 'expo-symbols';
import { Pressable, Text, View } from 'react-native';

import { colors } from '@/theme/tokens';

/**
 * A labelled checkbox. The whole row is the tap target. Checked: a `focus` mint box with an
 * `on-focus` check; unchecked: a ground box with a 2px `line` outline (X01-R02).
 */
export function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      onPress={() => onChange(!checked)}
      className="min-h-tap flex-row items-center gap-s3 py-s1"
    >
      <View
        className={`h-[28px] w-[28px] items-center justify-center rounded-[8px] ${
          checked ? 'bg-focus' : 'border-2 border-line bg-ground'
        }`}
      >
        {checked ? (
          <SymbolView
            name={{ ios: 'checkmark', android: 'check', web: 'check' }}
            size={18}
            tintColor={colors['on-focus']}
          />
        ) : null}
      </View>
      <Text className="flex-1 text-body font-sans-semibold text-text">{label}</Text>
    </Pressable>
  );
}
