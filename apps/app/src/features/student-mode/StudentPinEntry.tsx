import * as Speech from 'expo-speech';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PinPad } from '@/components/student-mode/PinPad';
import { StudentAvatar, avatarNumber } from '@/components/students/StudentAvatar';
import { Notice } from '@/components/ui/Notice';
import { colors } from '@/theme/tokens';

import { devicePairingStore, type DevicePairingStore } from './device-secret';
import { lockoutWait, type LockoutWait } from './lockout-wait';
import { studentDeviceApi, type DeviceStudent, type StudentDeviceApi } from './student-device-api';
import { studentSessionStore, type StudentSessionStore } from './student-session';
import { nightSky } from '@/theme/effects';

type Feedback =
  | { kind: 'incorrect' | 'studentPinMissing' | 'offline' | 'unknown' }
  | { kind: 'locked'; wait: LockoutWait };

const speakAloud = (text: string, language: string) => {
  void Speech.stop();
  Speech.speak(text, { language });
};

export interface StudentPinEntryProps {
  student: DeviceStudent;
  /** The student session is stored: open the student home. */
  onSignedIn: () => void;
  /** The device secret is cleared: the route shows the unlinked state (M01-R14). */
  onDeviceRevoked: () => void;
  /** Back to the profile picker. */
  onBack: () => void;
  api?: StudentDeviceApi;
  pairingStore?: DevicePairingStore;
  sessionStore?: StudentSessionStore;
  speak?: (text: string, language: string) => void;
}

/**
 * The chosen student's PIN entry (M01-R11, M01-R12): their avatar, "Hola, {name}", an "Escuchar"
 * button that reads the instruction aloud, and the `PinPad`. A wrong PIN gets a calm retry with
 * no attempt count; a lockout shows the wait from `retryAfterSeconds`. The app keeps no attempt
 * counter of its own, and the PIN is never stored or logged.
 */
export function StudentPinEntry({
  student,
  onSignedIn,
  onDeviceRevoked,
  onBack,
  api = studentDeviceApi,
  pairingStore = devicePairingStore,
  sessionStore = studentSessionStore,
  speak = speakAloud,
}: StudentPinEntryProps) {
  const { t, i18n } = useTranslation();
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const name = student.displayName;

  const changePin = (next: string) => {
    setPin(next);
    if (feedback?.kind === 'incorrect') setFeedback(null);
  };

  const revoke = async () => {
    await pairingStore.clear();
    onDeviceRevoked();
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
      const result = await api.startSession({ pairing, studentId: student.id, pin });
      if (result.ok) {
        await sessionStore.save(result.session);
        onSignedIn();
        return;
      }
      setPin('');
      switch (result.error) {
        case 'deviceRevoked':
          await revoke();
          return;
        case 'pinIncorrect':
          setFeedback({ kind: 'incorrect' });
          setShakeKey((key) => key + 1);
          return;
        case 'pinLocked':
          setFeedback({ kind: 'locked', wait: lockoutWait(result.retryAfterSeconds) });
          return;
        default:
          setFeedback({ kind: result.error });
      }
    } catch {
      setFeedback({ kind: 'unknown' });
    } finally {
      setBusy(false);
    }
  }

  const message =
    feedback === null
      ? null
      : feedback.kind === 'locked'
        ? t(`pinPad.errors.${feedback.wait.key}`, { count: feedback.wait.count })
        : t(`pinPad.errors.${feedback.kind}`);

  return (
    <SafeAreaView className="flex-1 bg-ground" style={nightSky}>
      <ScrollView contentContainerClassName="grow px-s4 pb-s6 pt-s4">
        <View className="w-full grow gap-s5 tablet:mx-auto tablet:w-[400px]">
          <View className="flex-row items-center justify-between gap-s3">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('pinPad.back')}
              onPress={onBack}
              disabled={busy}
              className="min-h-tap flex-row items-center gap-s1 rounded-full px-s2 active:bg-surface-2"
            >
              <SymbolView
                name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }}
                size={18}
                tintColor={colors.text}
              />
              <Text className="text-secondary font-sans-semibold text-text">
                {t('pinPad.back')}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('pinPad.listen')}
              onPress={() =>
                speak(`${t('pinPad.title', { name })}. ${t('pinPad.instruction')}`, i18n.language)
              }
              className="min-h-tap flex-row items-center gap-s2 rounded-full border-2 border-line px-s3 active:bg-surface-2"
            >
              <SymbolView
                name={{ ios: 'speaker.wave.2.fill', android: 'volume_up', web: 'volume_up' }}
                size={18}
                tintColor={colors.text}
              />
              <Text className="text-secondary font-sans-semibold text-text">
                {t('pinPad.listen')}
              </Text>
            </Pressable>
          </View>

          <View className="items-center gap-s3">
            <StudentAvatar
              avatar={student.avatar}
              iconSize={48}
              className="h-[96px] w-[96px]"
              accessibilityLabel={
                student.avatar
                  ? t('studentForm.avatar.named', { number: avatarNumber(student.avatar), name })
                  : undefined
              }
            />
            <Text
              accessibilityRole="header"
              className="text-center font-display text-title text-text"
            >
              {t('pinPad.title', { name })}
            </Text>
            <Text className="font-sans text-center text-body text-text-2">
              {t('pinPad.instruction')}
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
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
