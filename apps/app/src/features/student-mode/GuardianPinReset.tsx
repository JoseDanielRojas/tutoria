import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PinFields, pinProblem } from '@/components/students/PinFields';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';

import { guardianPinApi, type GuardianPinApi } from './guardian-pin-api';
import { reauthIntentStore, type ReauthIntentStore, type ReauthReason } from './reauth-intent';
import { nightSky } from '@/theme/effects';

export interface GuardianPinResetProps {
  /** The new PIN is saved: the route opens the guardian home. */
  onDone: () => void;
  /** The sign-in is too old (`RECENT_AUTH_REQUIRED`): the route opens the sign-in again. */
  onReauth: (reason: ReauthReason) => void;
  api?: GuardianPinApi;
  intents?: ReauthIntentStore;
}

/**
 * A new guardian PIN without the old one (M01-R13), right after a full sign-in: "Olvidé mi PIN" or
 * the 5th wrong attempt on the exit pad. The API allows it for 5 minutes after the sign-in
 * (BE-AUTH-09); later it answers `RECENT_AUTH_REQUIRED` and the guardian signs in again. Saving it
 * also clears the guardian's PIN lockouts. Ajustes adds the change with the current PIN (task 13).
 */
export function GuardianPinReset({
  onDone,
  onReauth,
  api = guardianPinApi,
  intents = reauthIntentStore,
}: GuardianPinResetProps) {
  const { t } = useTranslation();
  const [pins, setPins] = useState({ pin: '', confirm: '' });
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<'offline' | 'unknown' | null>(null);

  async function save() {
    setShowErrors(true);
    if (pinProblem(pins.pin, pins.confirm)) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await api.reset(pins.pin);
      if (result.ok) {
        onDone();
        return;
      }
      if (result.error === 'recentAuthRequired') {
        await intents.mark('recentAuth');
        onReauth('recentAuth');
        return;
      }
      setNotice(result.error);
    } catch {
      setNotice('unknown');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-ground" style={nightSky}>
      <ScrollView
        contentContainerClassName="grow px-s4 pb-s6 pt-s6"
        keyboardShouldPersistTaps="handled"
      >
        <View className="w-full grow gap-s5 tablet:mx-auto tablet:w-[480px]">
          <View className="gap-s2">
            <Text accessibilityRole="header" className="font-display text-title text-text">
              {t('guardianPinReset.title')}
            </Text>
            <Text className="font-sans text-body text-text-2">{t('guardianPinReset.body')}</Text>
          </View>

          <View className="grow gap-s5">
            <PinFields
              pin={pins.pin}
              confirm={pins.confirm}
              onChange={setPins}
              showErrors={showErrors}
              title={t('guardianPinReset.pin.title')}
              hint={t('guardianPinReset.pin.hint')}
            />
            {notice ? (
              <Notice tone="error" message={t(`guardianPinReset.errors.${notice}`)} />
            ) : null}
          </View>

          <Button label={t('guardianPinReset.save')} loading={busy} onPress={() => void save()} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
