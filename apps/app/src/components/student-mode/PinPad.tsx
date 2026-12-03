import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, Animated, Platform, Pressable, Text, View } from 'react-native';

import { colors } from '@/theme/tokens';

export const PIN_MIN = 4;
export const PIN_MAX = 6;

const ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['delete', '0', 'enter'],
] as const;

export interface PinPadProps {
  value: string;
  onChange: (value: string) => void;
  /** Only from the "Entrar" key: no auto-submit, so the API never reveals the PIN length. */
  onSubmit: () => void;
  /** While the PIN is checked: keys are locked. */
  busy: boolean;
  /** Bump it on `PIN_INCORRECT` to shake the dots once (never under Reduce Motion). */
  shakeKey: number;
}

/**
 * The student PIN pad (M01-R12): 4-6 masked dots, a 3×4 keypad with keys of at least 56 pt in the
 * display face, delete, and "Entrar" enabled from 4 digits. Screen readers hear how many digits
 * were typed, never the digits (M01-AC11).
 */
export function PinPad({ value, onChange, onSubmit, busy, shakeKey }: PinPadProps) {
  const { t } = useTranslation();
  const [shake] = useState(() => new Animated.Value(0));
  // Fast taps can land before the parent re-renders: each key builds on the latest value.
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);

  useEffect(() => {
    if (shakeKey === 0) return;
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (!active || reduced) return;
      const step = (toValue: number) =>
        Animated.timing(shake, {
          toValue,
          duration: 60,
          useNativeDriver: Platform.OS !== 'web',
        });
      Animated.sequence([step(10), step(-10), step(6), step(-6), step(0)]).start();
    });
    return () => {
      active = false;
    };
  }, [shakeKey, shake]);

  const slots = Math.max(PIN_MIN, value.length);
  const canSubmit = value.length >= PIN_MIN && !busy;

  const press = (key: (typeof ROWS)[number][number]) => {
    if (key === 'enter') {
      onSubmit();
      return;
    }
    const current = latest.current;
    const next = key === 'delete' ? current.slice(0, -1) : (current + key).slice(0, PIN_MAX);
    latest.current = next;
    onChange(next);
  };

  return (
    <View className="gap-s5">
      <Animated.View
        accessible
        accessibilityLabel={t('pinPad.entered', { count: value.length })}
        accessibilityLiveRegion="polite"
        style={{ transform: [{ translateX: shake }] }}
      >
        {/* NativeWind styles plain views only, so the row lives inside the animated wrapper. */}
        <View className="flex-row justify-center gap-s3">
          {Array.from({ length: slots }, (_, i) => (
            <View
              key={i}
              className={`h-[20px] w-[20px] rounded-full border-2 ${
                i < value.length ? 'border-text bg-text' : 'border-line'
              }`}
            />
          ))}
        </View>
      </Animated.View>

      <View className="gap-s3">
        {ROWS.map((row) => (
          <View key={row.join('')} className="flex-row gap-s3">
            {row.map((key) => {
              const isEnter = key === 'enter';
              const disabled = busy || (isEnter && !canSubmit);
              const label =
                key === 'delete' ? t('pinPad.delete') : isEnter ? t('pinPad.enter') : key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  accessibilityState={{ disabled }}
                  disabled={disabled}
                  onPress={() => press(key)}
                  // One Primary Rule: "Entrar" is the only primary; off, it moves to Track Navy.
                  className={`min-h-[64px] flex-1 items-center justify-center rounded-control ${
                    isEnter
                      ? canSubmit
                        ? 'bg-primary active:bg-primary-press'
                        : 'bg-surface-3'
                      : 'bg-surface-2 active:bg-surface-3'
                  }`}
                >
                  {key === 'delete' ? (
                    <SymbolView
                      name={{ ios: 'delete.left', android: 'backspace', web: 'backspace' }}
                      size={28}
                      tintColor={colors.text}
                    />
                  ) : (
                    <Text
                      className={`font-display ${
                        isEnter
                          ? `text-action ${canSubmit ? 'text-on-primary' : 'text-text-2'}`
                          : 'text-title text-text'
                      }`}
                    >
                      {label}
                    </Text>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}
