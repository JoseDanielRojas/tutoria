import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { TextField } from '@/components/ui/TextField';

const PIN = /^\d{4,6}$/;

export type PinProblem = 'format' | 'mismatch';

/** `Pin` in the contract: 4-6 digits, typed twice and equal. `null` when it can be sent. */
export function pinProblem(pin: string, confirm: string): PinProblem | null {
  if (!PIN.test(pin)) return 'format';
  return pin === confirm ? null : 'mismatch';
}

const digitsOnly = (value: string) => value.replace(/\D/g, '').slice(0, 6);

/**
 * The student PIN, typed twice in masked numeric fields (M01-R05). The full `PinPad` is for
 * students entering student mode (task 10). The PIN is never logged or stored on the device.
 */
export function PinFields({
  pin,
  confirm,
  onChange,
  showErrors,
}: {
  pin: string;
  confirm: string;
  onChange: (next: { pin: string; confirm: string }) => void;
  /** Show problems only after the guardian tried to save, not while typing. */
  showErrors: boolean;
}) {
  const { t } = useTranslation();
  const problem = showErrors ? pinProblem(pin, confirm) : null;
  const reveal = { show: t('studentForm.pin.show'), hide: t('studentForm.pin.hide') };
  return (
    <View className="gap-s3">
      <Text accessibilityRole="header" className="text-secondary font-semibold text-text">
        {t('studentForm.pin.title')}
      </Text>
      <Text className="text-caption text-text-2">{t('studentForm.pin.hint')}</Text>
      <TextField
        label={t('studentForm.pin.label')}
        value={pin}
        onChangeText={(value) => onChange({ pin: digitsOnly(value), confirm })}
        error={problem === 'format' ? t('studentForm.pin.format') : undefined}
        secure
        revealLabels={reveal}
        keyboardType="number-pad"
        autoComplete="off"
        textContentType="none"
        maxLength={6}
      />
      <TextField
        label={t('studentForm.pin.confirmLabel')}
        value={confirm}
        onChangeText={(value) => onChange({ pin, confirm: digitsOnly(value) })}
        error={problem === 'mismatch' ? t('studentForm.pin.mismatch') : undefined}
        secure
        revealLabels={reveal}
        keyboardType="number-pad"
        autoComplete="off"
        textContentType="none"
        maxLength={6}
      />
    </View>
  );
}
