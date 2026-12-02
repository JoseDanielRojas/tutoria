import { createElement, useState, type ChangeEvent, type CSSProperties } from 'react';
import { Text, View } from 'react-native';

import { colors, fontSize, radius, spacing } from '@/theme/tokens';

import { parseIsoDate, toIsoDate, type DateFieldProps } from './date-value';

const INPUT_STYLE: CSSProperties = {
  minHeight: 44,
  boxSizing: 'border-box',
  width: '100%',
  padding: spacing.s3,
  borderRadius: radius.control,
  outline: 'none',
  background: colors.ground,
  colorScheme: 'dark',
  fontFamily: 'inherit',
  fontSize: fontSize.body[0],
};

/** Web: the browser's own `<input type="date">`, styled like `TextField`. */
export function DateField({
  label,
  value,
  onChange,
  minimumDate,
  maximumDate,
  error,
}: DateFieldProps) {
  const [focused, setFocused] = useState(false);
  const input = createElement('input', {
    type: 'date',
    'aria-label': label,
    'aria-invalid': error ? true : undefined,
    value: value ?? '',
    min: minimumDate ? toIsoDate(minimumDate) : undefined,
    max: maximumDate ? toIsoDate(maximumDate) : undefined,
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      if (parseIsoDate(event.target.value)) onChange(event.target.value);
    },
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
    style: {
      ...INPUT_STYLE,
      border: `2px solid ${focused ? colors.accent : colors.line}`,
      color: value ? colors.text : colors['text-3'],
    },
  });
  return (
    <View className="gap-s1">
      <Text className="text-secondary font-semibold text-text">{label}</Text>
      {input}
      {error ? (
        <Text accessibilityLiveRegion="polite" className="text-caption text-text">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
