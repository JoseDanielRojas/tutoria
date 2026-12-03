import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text } from 'react-native';

import { colors } from '@/theme/tokens';

type Variant = 'primary' | 'outline' | 'text';

const CONTAINER: Record<Variant, string> = {
  // One Primary Rule: at most one violet primary per view (X01-R02).
  primary: 'min-h-[60px] rounded-control bg-primary active:bg-primary-press',
  outline: 'min-h-tap rounded-full border-2 border-line active:bg-surface-2',
  text: 'min-h-tap',
};

const LABEL: Record<Variant, string> = {
  primary: 'font-display text-action text-on-primary',
  outline: 'text-secondary font-sans-semibold text-text',
  text: 'text-secondary font-sans-semibold text-text',
};

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
  icon?: ReactNode;
  accessibilityHint?: string;
  /** When the visible label is not enough on its own, e.g. "Desvincular {name}" in a list. */
  accessibilityLabel?: string;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  icon,
  accessibilityHint,
  accessibilityLabel,
}: ButtonProps) {
  const inactive = disabled || loading;
  // Never-Dim-Text: a disabled primary moves to the Track Navy fill instead of fading.
  const off = disabled && !loading && variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      className={`flex-row items-center justify-center gap-s2 px-s4 py-s2 ${
        off ? 'min-h-[60px] rounded-control bg-surface-3' : CONTAINER[variant]
      }`}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? colors['on-primary'] : colors.text} />
      ) : (
        <>
          {icon}
          {/* Long labels wrap centered instead of running off the edge (e.g. M01-R06). */}
          <Text
            className={`shrink text-center ${
              off ? 'font-display text-action text-text-2' : LABEL[variant]
            }`}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}
