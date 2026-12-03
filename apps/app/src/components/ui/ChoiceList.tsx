import { SymbolView } from 'expo-symbols';
import { Pressable, Text, View } from 'react-native';

import { colors } from '@/theme/tokens';

export interface Choice<T extends string> {
  value: T;
  label: string;
}

/**
 * Single choice from a short list, as radio rows. Selected option (DESIGN.md): Track Navy fill
 * with a mint `focus` ring, plus a check so the state never relies on color alone.
 */
export function ChoiceList<T extends string>({
  label,
  choices,
  selected,
  onSelect,
}: {
  label: string;
  choices: readonly Choice<T>[];
  selected: T;
  onSelect: (value: T) => void;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} className="gap-s2">
      {choices.map((choice) => {
        const on = choice.value === selected;
        return (
          <Pressable
            key={choice.value}
            accessibilityRole="radio"
            accessibilityLabel={choice.label}
            accessibilityState={{ checked: on }}
            onPress={() => onSelect(choice.value)}
            className={`min-h-tap flex-row items-center justify-between rounded-control px-s3 py-s2 ${
              on
                ? 'border-[3px] border-focus bg-surface-3'
                : 'border-2 border-line active:bg-surface-2'
            }`}
          >
            <Text className="font-sans text-body text-text">{choice.label}</Text>
            {on ? (
              <SymbolView
                name={{ ios: 'checkmark', android: 'check', web: 'check' }}
                size={20}
                tintColor={colors.focus}
              />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}
