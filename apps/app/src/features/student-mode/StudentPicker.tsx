import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StudentAvatar } from '@/components/students/StudentAvatar';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { colors } from '@/theme/tokens';

import { devicePairingStore, type DevicePairingStore } from './device-secret';
import {
  studentDeviceApi,
  type DeviceStudent,
  type StudentDeviceApi,
  type StudentDeviceError,
} from './student-device-api';
import { nightSky } from '@/theme/effects';

type Load =
  | { status: 'loading' }
  | { status: 'error'; error: StudentDeviceError }
  | { status: 'ready'; students: DeviceStudent[] };

export interface StudentPickerProps {
  onChoose: (student: DeviceStudent) => void;
  /** The device secret is cleared: the route shows the unlinked state (M01-R14). */
  onDeviceRevoked: () => void;
  /** The "Modo encargado" lock: the guardian PIN exit (M01-R13). */
  onGuardianMode: () => void;
  api?: StudentDeviceApi;
  store?: DevicePairingStore;
}

/**
 * The profile picker of a device in student mode (M01-R11): "¿Quién va a estudiar?" and each
 * student of the family as a large avatar tile with their name, two columns on phones and four on
 * tablets. A small "Modo encargado" lock leads to the guardian exit.
 */
export function StudentPicker({
  onChoose,
  onDeviceRevoked,
  onGuardianMode,
  api = studentDeviceApi,
  store = devicePairingStore,
}: StudentPickerProps) {
  const { t } = useTranslation();
  const [load, setLoad] = useState<Load>({ status: 'loading' });

  const fetchStudents = useCallback(() => {
    let active = true;
    void (async () => {
      try {
        const pairing = await store.load();
        const result = pairing ? await api.listStudents(pairing) : null;
        if (!active) return;
        if (result?.ok) {
          setLoad({ status: 'ready', students: result.students });
        } else if (result && result.error !== 'deviceRevoked') {
          setLoad({ status: 'error', error: result.error });
        } else {
          // No pairing stored, or the API says the device is revoked (M01-R14).
          await store.clear();
          onDeviceRevoked();
        }
      } catch {
        if (active) setLoad({ status: 'error', error: 'unknown' });
      }
    })();
    return () => {
      active = false;
    };
  }, [api, store, onDeviceRevoked]);

  useEffect(fetchStudents, [fetchStudents]);

  const retry = () => {
    setLoad({ status: 'loading' });
    fetchStudents();
  };

  return (
    <SafeAreaView className="flex-1 bg-ground" style={nightSky}>
      <ScrollView contentContainerClassName="grow px-s4 pb-s6 pt-s4">
        <View className="w-full grow gap-s5 desktop:mx-auto desktop:max-w-[960px]">
          <View className="flex-row justify-end">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('studentPicker.guardianMode')}
              onPress={onGuardianMode}
              className="min-h-tap flex-row items-center gap-s2 rounded-full px-s3 active:bg-surface-2"
            >
              <SymbolView
                name={{ ios: 'lock.fill', android: 'lock', web: 'lock' }}
                size={18}
                tintColor={colors['text-2']}
              />
              <Text className="text-caption font-sans-semibold text-text-2">
                {t('studentPicker.guardianMode')}
              </Text>
            </Pressable>
          </View>

          <Text
            accessibilityRole="header"
            className="text-center font-display text-title text-text"
          >
            {t('studentMode.pickProfile')}
          </Text>

          {load.status === 'loading' ? (
            <View className="grow items-center justify-center">
              <ActivityIndicator color={colors.text} />
            </View>
          ) : null}

          {load.status === 'error' ? (
            <View className="gap-s3">
              <Notice tone="error" message={t(`studentPicker.errors.${load.error}`)} />
              <Button variant="outline" label={t('common.retry')} onPress={retry} />
            </View>
          ) : null}

          {load.status === 'ready' && load.students.length === 0 ? (
            <Notice message={t('studentPicker.empty')} />
          ) : null}

          {load.status === 'ready' && load.students.length > 0 ? (
            <View className="-mx-s2 flex-row flex-wrap">
              {load.students.map((student) => (
                <View key={student.id} className="w-1/2 p-s2 tablet:w-1/4">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={student.displayName}
                    accessibilityHint={t('studentPicker.chooseHint')}
                    onPress={() => onChoose(student)}
                    className="items-center gap-s3 rounded-control bg-surface-2 p-s4 active:bg-surface-3"
                  >
                    <StudentAvatar
                      avatar={student.avatar}
                      iconSize={56}
                      className="h-[112px] w-[112px]"
                    />
                    <Text
                      numberOfLines={2}
                      className="text-center font-display text-title text-text"
                    >
                      {student.displayName}
                    </Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
