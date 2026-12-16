import type { HelpAction } from '@tutoria/contracts';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

export interface HelpBarProps {
  /** A turn is in flight: all four are disabled (M05-R10, M05-AC06). */
  busy: boolean;
  onHelp: (action: HelpAction) => void;
  onRepeat: () => void;
  /** There is a tutor message to read again. */
  canRepeat: boolean;
}

// Decorative: the word under each icon is the button's name.
const ICONS = { didnt_understand: '🤔', hint: '💡', another_example: '🔁', repeat: '🔊' } as const;
const HELP: HelpAction[] = ['didnt_understand', 'hint', 'another_example'];

/**
 * The four help buttons, always visible under the answer (M05-R10, FE-SES-02): three send a
 * `help` turn, «Repetir en voz alta» reads Frankie's last message on the device and sends nothing.
 * 56 dp tall (M05-R21).
 */
export function HelpBar({ busy, onHelp, onRepeat, canRepeat }: HelpBarProps) {
  const { t } = useTranslation();
  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel={t('session.help.label')}
      className="flex-row gap-s1 border-t border-line pt-s2"
    >
      {HELP.map((action) => (
        <HelpButton
          key={action}
          icon={ICONS[action]}
          label={t(`session.student.help.${action}`)}
          disabled={busy}
          onPress={() => onHelp(action)}
        />
      ))}
      <HelpButton
        icon={ICONS.repeat}
        label={t('session.help.repeat')}
        hint={t('session.help.repeatHint')}
        disabled={busy || !canRepeat}
        onPress={onRepeat}
      />
    </View>
  );
}

function HelpButton({
  icon,
  label,
  hint,
  disabled,
  onPress,
}: {
  icon: string;
  label: string;
  hint?: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-[56px] flex-1 items-center justify-center gap-s1 rounded-control px-s1 active:bg-surface-2 ${
        disabled ? 'opacity-40' : ''
      }`}
    >
      <Text importantForAccessibility="no" className="text-lead">
        {icon}
      </Text>
      <Text className="text-center font-sans-bold text-caption text-text-2">{label}</Text>
    </Pressable>
  );
}
