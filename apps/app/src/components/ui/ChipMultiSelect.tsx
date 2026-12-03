import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, Text, View } from 'react-native';

import { colors } from '@/theme/tokens';

export interface ChipOption<T extends string> {
  value: T;
  label: string;
  /** 16px line icon (DESIGN.md interest chip). */
  icon?: SymbolViewProps['name'];
}

/**
 * Multi-select chips (fully rounded pills). Selected: Track Navy with a 3px mint `focus` ring and a check,
 * so the state never relies on color alone. At `max`, unselected chips are disabled and `maxHint`
 * says why; their text keeps full contrast (Never-Dim-Text).
 */
export function ChipMultiSelect<T extends string>({
  label,
  hint,
  options,
  selected,
  onChange,
  max,
  maxHint,
  error,
}: {
  label: string;
  hint?: string;
  options: readonly ChipOption<T>[];
  selected: readonly T[];
  onChange: (selected: T[]) => void;
  max?: number;
  /** Shown once `max` chips are selected. */
  maxHint?: string;
  error?: string | undefined;
}) {
  const full = max !== undefined && selected.length >= max;

  function toggle(value: T) {
    if (selected.includes(value)) onChange(selected.filter((v) => v !== value));
    else if (!full) onChange([...selected, value]);
  }

  return (
    <View className="gap-s2">
      <Text accessibilityRole="header" className="text-secondary font-sans-semibold text-text">
        {label}
      </Text>
      {hint ? <Text className="font-sans text-caption text-text-2">{hint}</Text> : null}
      <View accessibilityLabel={label} className="flex-row flex-wrap gap-s2">
        {options.map((option) => {
          const on = selected.includes(option.value);
          const disabled = full && !on;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="checkbox"
              accessibilityLabel={option.label}
              accessibilityState={{ checked: on, disabled }}
              disabled={disabled}
              onPress={() => toggle(option.value)}
              className={`min-h-tap flex-row items-center gap-s2 rounded-full px-s4 ${
                on
                  ? 'border-[3px] border-focus bg-surface-3'
                  : disabled
                    ? 'border-2 border-line bg-ground'
                    : 'border-2 border-transparent bg-surface-2 active:bg-surface-3'
              }`}
            >
              {option.icon ? (
                <SymbolView name={option.icon} size={16} tintColor={colors.text} />
              ) : null}
              <Text className="text-secondary font-sans-semibold text-text">{option.label}</Text>
              {on ? (
                <SymbolView
                  name={{ ios: 'checkmark', android: 'check', web: 'check' }}
                  size={16}
                  tintColor={colors.focus}
                />
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" className="font-sans text-caption text-text">
          {error}
        </Text>
      ) : null}
      {full && maxHint ? (
        <Text accessibilityLiveRegion="polite" className="font-sans text-caption text-text-2">
          {maxHint}
        </Text>
      ) : null}
    </View>
  );
}
