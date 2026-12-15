import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PinFields, pinProblem } from '@/components/students/PinFields';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { TextField } from '@/components/ui/TextField';

import { devicePairingStore, type DevicePairingStore } from './device-secret';
import {
  studentModeApi,
  type DevicePlatform,
  type StudentModeApi,
  type StudentModeError,
} from './student-mode-api';
import { nightSky } from '@/theme/effects';

/** `PairDeviceRequest.name` in the contract: 1-60 characters after trimming. */
const NAME_MAX = 60;

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready' };
type NoticeKey = StudentModeError | 'pinMissing';

export interface StudentModeSetupProps {
  platform: DevicePlatform;
  /** Prefilled and editable (M01-R10): the model name, or a platform name when the OS hides it. */
  defaultDeviceName: string;
  /** The secret is stored: the guard moves this device to the student picker. */
  onPaired: () => void;
  onCancel: () => void;
  api?: StudentModeApi;
  store?: DevicePairingStore;
}

/**
 * Turns on student mode on this device (M01-R09, M01-R10): the first time in the family, the
 * guardian creates a guardian PIN (typed twice) before pairing; then `POST /v1/devices` with an
 * editable device name, and the secret goes only to the secure-store adapter.
 */
export function StudentModeSetup({
  platform,
  defaultDeviceName,
  onPaired,
  onCancel,
  api = studentModeApi,
  store = devicePairingStore,
}: StudentModeSetupProps) {
  const { t } = useTranslation();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [needsPin, setNeedsPin] = useState(false);
  const [pins, setPins] = useState({ pin: '', confirm: '' });
  const [name, setName] = useState(defaultDeviceName);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<NoticeKey | null>(null);

  const fetchPinStatus = useCallback(() => {
    let active = true;
    api.hasGuardianPin().then(
      (hasPin) => {
        if (!active) return;
        setNeedsPin(!hasPin);
        setLoad({ status: 'ready' });
      },
      () => {
        if (active) setLoad({ status: 'error' });
      },
    );
    return () => {
      active = false;
    };
  }, [api]);

  useEffect(fetchPinStatus, [fetchPinStatus]);

  const retry = () => {
    setLoad({ status: 'loading' });
    fetchPinStatus();
  };

  const trimmedName = name.trim();
  const nameError =
    showErrors && trimmedName.length === 0 ? t('studentModeSetup.deviceName.required') : undefined;

  async function activate() {
    setShowErrors(true);
    if (needsPin && pinProblem(pins.pin, pins.confirm)) return;
    if (trimmedName.length === 0) return;

    setNotice(null);
    setBusy(true);
    try {
      if (needsPin) {
        const set = await api.setGuardianPin(pins.pin);
        if (!set.ok) {
          setNotice(set.error);
          return;
        }
        // Set once: a failed pairing below retries without asking for the PIN again.
        setNeedsPin(false);
        setPins({ pin: '', confirm: '' });
      }
      const paired = await api.pairDevice({ name: trimmedName, platform });
      if (!paired.ok) {
        if (paired.error === 'pinMissing') {
          setNeedsPin(true);
          setShowErrors(false);
        }
        setNotice(paired.error);
        return;
      }
      await store.save({ deviceId: paired.deviceId, deviceSecret: paired.deviceSecret });
      onPaired();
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
              {t('studentModeSetup.title')}
            </Text>
            <Text className="font-sans text-body text-text-2">{t('studentModeSetup.body')}</Text>
          </View>

          {load.status === 'error' ? (
            <View className="gap-s3">
              <Notice tone="error" message={t('studentModeSetup.loadError')} />
              <Button variant="outline" label={t('common.retry')} onPress={retry} />
            </View>
          ) : null}

          {load.status === 'ready' ? (
            <View className="grow gap-s5">
              {needsPin ? (
                <PinFields
                  pin={pins.pin}
                  confirm={pins.confirm}
                  onChange={setPins}
                  showErrors={showErrors}
                  title={t('studentModeSetup.pin.title')}
                  hint={t('studentModeSetup.pin.hint')}
                />
              ) : null}
              <TextField
                label={t('studentModeSetup.deviceName.label')}
                hint={t('studentModeSetup.deviceName.hint')}
                value={name}
                onChangeText={setName}
                error={nameError}
                autoCapitalize="sentences"
                maxLength={NAME_MAX}
              />
              {notice ? (
                <Notice tone="error" message={t(`studentModeSetup.errors.${notice}`)} />
              ) : null}
            </View>
          ) : null}

          <View className="gap-s3">
            {load.status === 'ready' ? (
              <Button
                label={t('studentModeSetup.activate')}
                loading={busy}
                onPress={() => void activate()}
              />
            ) : null}
            <Button
              variant="outline"
              label={t('studentModeSetup.notNow')}
              disabled={busy}
              onPress={onCancel}
            />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
