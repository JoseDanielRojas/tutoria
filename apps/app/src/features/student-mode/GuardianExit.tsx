import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PinPad } from '@/components/student-mode/PinPad';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { LevelThemeProvider } from '@/theme/LevelThemeProvider';
import { colors } from '@/theme/tokens';

import { devicePairingStore, type DevicePairingStore } from './device-secret';
import { guardianPinApi, type GuardianPinApi } from './guardian-pin-api';
import { unlockGuardianMode } from './guardian-unlock';
import { reauthIntentStore, type ReauthIntentStore, type ReauthReason } from './reauth-intent';
import { studentSessionStore, type StudentSessionStore } from './student-session';
import { nightSky } from '@/theme/effects';

type Feedback = { kind: 'incorrect'; attemptsRemaining: number } | { kind: 'offline' | 'unknown' };

export interface GuardianExitProps {
  /** Guardian mode is unlocked on this device: the route opens the guardian home. */
  onUnlocked: () => void;
  /** The re-auth mark is stored: the route opens the full sign-in. */
  onReauth: (reason: ReauthReason) => void;
  /** The device secret is cleared: the route shows the unlinked state (M01-R14). */
  onDeviceRevoked: () => void;
  /** Back to the profile picker. */
  onCancel: () => void;
  api?: GuardianPinApi;
  pairingStore?: DevicePairingStore;
  sessionStore?: StudentSessionStore;
  intents?: ReauthIntentStore;
  unlock?: () => void;
}

/**
 * Exit student mode (M01-R13): the guardian types the guardian PIN on the same keypad as the
 * students. A wrong PIN shows the attempts left (the guardian may see them, a student never does);
 * the 5th wrong attempt (`PIN_LOCKED`) and "Olvidé mi PIN" lead to a full sign-in and a new PIN.
 * The device stays paired: guardian mode stays open until the app closes or student mode is turned
 * on again. A successful exit signs out any student session on the device.
 */
export function GuardianExit({
  onUnlocked,
  onReauth,
  onDeviceRevoked,
  onCancel,
  api = guardianPinApi,
  pairingStore = devicePairingStore,
  sessionStore = studentSessionStore,
  intents = reauthIntentStore,
  unlock = unlockGuardianMode,
}: GuardianExitProps) {
  const { t } = useTranslation();
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const changePin = (next: string) => {
    setPin(next);
    if (feedback?.kind === 'incorrect') setFeedback(null);
  };

  const revoke = async () => {
    await pairingStore.clear();
    onDeviceRevoked();
  };

  const reauth = async (reason: ReauthReason) => {
    await intents.mark(reason);
    onReauth(reason);
  };

  async function submit() {
    setBusy(true);
    setFeedback(null);
    try {
      const pairing = await pairingStore.load();
      if (!pairing) {
        await revoke();
        return;
      }
      const result = await api.verify({ pin, deviceId: pairing.deviceId });
      setPin('');
      if (result.ok) {
        await sessionStore.clear();
        unlock();
        onUnlocked();
        return;
      }
      switch (result.error) {
        case 'pinIncorrect':
          setFeedback({ kind: 'incorrect', attemptsRemaining: result.attemptsRemaining });
          setShakeKey((key) => key + 1);
          return;
        case 'pinLocked':
          await reauth('locked');
          return;
        case 'sessionExpired':
          await reauth('session');
          return;
        case 'deviceRevoked':
          await revoke();
          return;
        default:
          setFeedback({ kind: result.error });
      }
    } catch {
      setPin('');
      setFeedback({ kind: 'unknown' });
    } finally {
      setBusy(false);
    }
  }

  const message =
    feedback === null
      ? null
      : feedback.kind === 'incorrect'
        ? t('guardianExit.errors.incorrect', { count: feedback.attemptsRemaining })
        : t(`guardianExit.errors.${feedback.kind}`);

  return (
    // A guardian surface inside the student area: the guardian type ramp (X01-R04).
    <LevelThemeProvider level="secondary">
      <SafeAreaView className="flex-1 bg-ground" style={nightSky}>
        <ScrollView contentContainerClassName="grow px-s4 pb-s6 pt-s4">
          <View className="w-full grow gap-s5 tablet:mx-auto tablet:w-[400px]">
            <View className="flex-row">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('guardianExit.back')}
                onPress={onCancel}
                disabled={busy}
                className="min-h-tap flex-row items-center gap-s1 rounded-full px-s2 active:bg-surface-2"
              >
                <SymbolView
                  name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }}
                  size={18}
                  tintColor={colors.text}
                />
                <Text className="text-secondary font-sans-semibold text-text">
                  {t('guardianExit.back')}
                </Text>
              </Pressable>
            </View>

            <View className="items-center gap-s3">
              <View className="h-[64px] w-[64px] items-center justify-center rounded-full bg-surface-2">
                <SymbolView
                  name={{ ios: 'lock.fill', android: 'lock', web: 'lock' }}
                  size={28}
                  tintColor={colors.text}
                />
              </View>
              <Text
                accessibilityRole="header"
                className="text-center font-display text-title text-text"
              >
                {t('guardianExit.title')}
              </Text>
              <Text className="font-sans text-center text-body text-text-2">
                {t('guardianExit.body')}
              </Text>
            </View>

            {message ? <Notice tone="error" message={message} /> : null}

            <PinPad
              value={pin}
              onChange={changePin}
              onSubmit={() => void submit()}
              busy={busy}
              shakeKey={shakeKey}
            />

            <View className="items-center">
              <Button
                variant="text"
                label={t('guardianExit.forgot')}
                disabled={busy}
                onPress={() => void reauth('forgot')}
              />
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </LevelThemeProvider>
  );
}
