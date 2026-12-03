import { Pressable, Text, View } from 'react-native';

export interface PillOption<T extends string | number> {
  value: T;
  label: string;
  /** Read by screen readers when the visible label is short (e.g. "4.º" → "Cuarto grado"). */
  accessibilityLabel?: string;
}

/**
 * Single choice as a row of pills (DESIGN.md: fully rounded pills for segmented choices). The
 * selected pill is Track Navy with a 3px mint `focus` ring; the others are Raised Navy.
 */
export function PillRadioGroup<T extends string | number>({
  label,
  hint,
  options,
  selected,
  onSelect,
  error,
}: {
  label: string;
  hint?: string;
  options: readonly PillOption<T>[];
  selected: T | null;
  onSelect: (value: T) => void;
  error?: string | undefined;
}) {
  return (
    <View className="gap-s2">
      <Text className="text-secondary font-sans-semibold text-text">{label}</Text>
      {hint ? <Text className="font-sans text-caption text-text-2">{hint}</Text> : null}
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        className="flex-row flex-wrap gap-s2"
      >
        {options.map((option) => {
          const on = option.value === selected;
          return (
            <Pressable
              key={String(option.value)}
              accessibilityRole="radio"
              accessibilityLabel={option.accessibilityLabel ?? option.label}
              accessibilityState={{ checked: on }}
              onPress={() => onSelect(option.value)}
              className={`min-h-tap min-w-tap items-center justify-center rounded-full px-s4 ${
                on
                  ? 'border-[3px] border-focus bg-surface-3'
                  : 'border-[3px] border-transparent bg-surface-2 active:bg-surface-3'
              }`}
            >
              <Text className="text-secondary font-sans-semibold text-text">{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" className="font-sans text-caption text-text">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
