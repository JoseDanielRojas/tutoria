import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { colors } from '@/theme/tokens';

export interface ListRowProps {
  label: string;
  hint?: string;
  /** A symbol in a round disc, or `leading` for something else (e.g. a student avatar). */
  icon?: SymbolViewProps['name'];
  leading?: ReactNode;
  onPress: () => void;
}

/** A row of a grouped list (Ajustes): icon, label, an optional hint and a chevron. */
export function ListRow({ label, hint, icon, leading, onPress }: ListRowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      className="min-h-tap flex-row items-center gap-s3 rounded-control px-s2 py-s2 active:bg-surface-2"
    >
      {leading ??
        (icon ? (
          <View className="h-[40px] w-[40px] items-center justify-center rounded-full bg-surface-2">
            <SymbolView name={icon} size={20} tintColor={colors.text} />
          </View>
        ) : null)}
      <View className="flex-1 gap-s1">
        <Text className="font-sans-semibold text-body text-text">{label}</Text>
        {hint ? <Text className="text-secondary font-sans text-text-2">{hint}</Text> : null}
      </View>
      <SymbolView
        name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
        size={16}
        tintColor={colors['text-2']}
      />
    </Pressable>
  );
}
