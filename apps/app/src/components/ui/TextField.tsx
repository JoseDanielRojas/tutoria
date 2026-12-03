import { useState } from 'react';
import { Pressable, Text, TextInput, View, type TextInputProps } from 'react-native';

import { colors } from '@/theme/tokens';

export interface TextFieldProps extends Pick<
  TextInputProps,
  | 'autoComplete'
  | 'keyboardType'
  | 'textContentType'
  | 'returnKeyType'
  | 'onSubmitEditing'
  | 'maxLength'
  | 'autoCapitalize'
> {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  hint?: string | undefined;
  error?: string | undefined;
  secure?: boolean;
  /** Labels for the show/hide toggle; required when `secure`. */
  revealLabels?: { show: string; hide: string };
}

/** Labelled input: Night Ground fill, 2px Rule outline, mint `focus` outline on focus (X01-R02). */
export function TextField({
  label,
  value,
  onChangeText,
  hint,
  error,
  secure = false,
  revealLabels,
  ...inputProps
}: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const message = error ?? hint;

  return (
    <View className="gap-s1">
      <Text className="text-secondary font-sans-semibold text-text">{label}</Text>
      <View
        className={`min-h-tap flex-row items-center rounded-control border-2 bg-ground ${
          focused ? 'border-focus' : 'border-line'
        }`}
      >
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={message}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          secureTextEntry={secure && !revealed}
          autoCapitalize="none"
          autoCorrect={false}
          placeholderTextColor={colors['text-3']}
          selectionColor={colors.focus}
          className="font-sans flex-1 px-s3 py-s3 text-body text-text"
          {...inputProps}
        />
        {secure && revealLabels ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? revealLabels.hide : revealLabels.show}
            onPress={() => setRevealed((r) => !r)}
            className="min-h-tap min-w-tap items-center justify-center px-s3"
          >
            <Text className="text-caption font-sans-semibold text-text-2">
              {revealed ? revealLabels.hide : revealLabels.show}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {message ? (
        <Text
          accessibilityLiveRegion={error ? 'polite' : 'none'}
          className={`font-sans text-caption ${error ? 'text-text' : 'text-text-2'}`}
        >
          {message}
        </Text>
      ) : null}
    </View>
  );
}
