import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { PinFields, pinProblem } from '@/components/students/PinFields';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { SettingsFrame } from '@/components/ui/SettingsFrame';
import { TextField } from '@/components/ui/TextField';
import {
  guardianPinApi,
  type ChangeGuardianPinResult,
  type GuardianPinApi,
} from '@/features/student-mode/guardian-pin-api';
import { lockoutWait } from '@/features/student-mode/lockout-wait';

const PIN = /^\d{4,6}$/;
const digitsOnly = (value: string) => value.replace(/\D/g, '').slice(0, 6);

type Outcome = { kind: 'changed' } | Exclude<ChangeGuardianPinResult, { ok: true }> | null;

export interface GuardianPinChangeProps {
  onBack?: () => void;
  /** "Olvidé mi PIN": a full sign-in, then a new PIN without the current one (M01-R13). */
  onForgot: () => void;
  api?: GuardianPinApi;
}

/**
 * Ajustes > PIN de encargado (M01-R15): the current PIN, then the new one twice, sent together with
 * `PUT /v1/me/pin`. The API allows 5 wrong current PINs in 15 minutes; "Olvidé mi PIN" is the way
 * out. PINs are never logged or kept once saved.
 */
export function GuardianPinChange({
  onBack,
  onForgot,
  api = guardianPinApi,
}: GuardianPinChangeProps) {
  const { t } = useTranslation();
  const [currentPin, setCurrentPin] = useState('');
  const [pins, setPins] = useState({ pin: '', confirm: '' });
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const reveal = { show: t('studentForm.pin.show'), hide: t('studentForm.pin.hide') };
  const currentInvalid = showErrors && !PIN.test(currentPin);

  async function save() {
    setShowErrors(true);
    setOutcome(null);
    if (!PIN.test(currentPin) || pinProblem(pins.pin, pins.confirm)) return;
    setBusy(true);
    const result = await api
      .change({ currentPin, pin: pins.pin })
      .catch((): ChangeGuardianPinResult => ({ ok: false, error: 'unknown' }));
    setBusy(false);
    if (!result.ok) {
      // A wrong current PIN is typed again; the new one stays.
      if (result.error === 'pinIncorrect') setCurrentPin('');
      setOutcome(result);
      return;
    }
    setCurrentPin('');
    setPins({ pin: '', confirm: '' });
    setShowErrors(false);
    setOutcome({ kind: 'changed' });
  }

  const lockedMessage = (retryAfterSeconds: number) => {
    const { key, count } = lockoutWait(retryAfterSeconds);
    return t(`guardianPinChange.errors.${key}`, { count });
  };

  let notice = null;
  if (outcome && 'kind' in outcome) {
    notice = <Notice tone="info" message={t('guardianPinChange.changed')} />;
  } else if (outcome) {
    const message =
      outcome.error === 'pinIncorrect'
        ? t('guardianExit.errors.incorrect', { count: outcome.attemptsRemaining })
        : outcome.error === 'pinLocked'
          ? lockedMessage(outcome.retryAfterSeconds)
          : t(`guardianPinChange.errors.${outcome.error}`);
    notice = <Notice tone="error" message={message} />;
  }

  return (
    <SettingsFrame
      title={t('guardianPinChange.title')}
      body={t('guardianPinChange.body')}
      onBack={onBack}
    >
      <View className="gap-s5">
        <TextField
          label={t('guardianPinChange.current')}
          value={currentPin}
          onChangeText={(value) => setCurrentPin(digitsOnly(value))}
          error={currentInvalid ? t('studentForm.pin.format') : undefined}
          secure
          revealLabels={reveal}
          keyboardType="number-pad"
          autoComplete="off"
          textContentType="none"
          maxLength={6}
        />
        <PinFields
          pin={pins.pin}
          confirm={pins.confirm}
          onChange={setPins}
          showErrors={showErrors}
          title={t('guardianPinChange.new.title')}
          hint={t('guardianPinChange.new.hint')}
        />
        {notice}
        <Button label={t('guardianPinChange.save')} loading={busy} onPress={() => void save()} />
        <View className="self-start">
          <Button variant="text" label={t('guardianExit.forgot')} onPress={onForgot} />
        </View>
      </View>
    </SettingsFrame>
  );
}
