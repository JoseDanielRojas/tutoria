import { SymbolView } from 'expo-symbols';
import { Pressable, Text, View } from 'react-native';

import { colors } from '@/theme/tokens';

/**
 * A labelled checkbox. The whole row is the tap target. Checked: amber box with an On-Amber
 * check; unchecked: Night Ground box with a 2px Rule outline (DESIGN.md inputs).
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
          checked ? 'bg-accent' : 'border-2 border-line bg-ground'
        }`}
      >
        {checked ? (
          <SymbolView
            name={{ ios: 'checkmark', android: 'check', web: 'check' }}
            size={18}
            tintColor={colors['on-accent']}
          />
        ) : null}
      </View>
      <Text className="flex-1 text-body font-semibold text-text">{label}</Text>
    </Pressable>
  );
}
