import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StudentAvatar, avatarNumber } from '@/components/students/StudentAvatar';
import { Button } from '@/components/ui/Button';
import type { CreatedStudent } from '@/features/students/created-student';
import { colors } from '@/theme/tokens';
import { nightSky } from '@/theme/effects';

export interface DoneStepProps {
  student: CreatedStudent;
  /** Student mode on this device: guardian PIN, pairing, then the picker (M01-R09, task 9). */
  onStartStudentMode: () => void;
  onGoHome: () => void;
}

/**
 * Done screen after the first student (M01-R06): the student's avatar large, a title that names
 * them, then "Empezar la primera clase en este teléfono" (the one primary) and "Ir al inicio".
 * It asks for no OS permission: notifications wait for the setup checklist (M01-R08).
 */
export function DoneStep({ student, onStartStudentMode, onGoHome }: DoneStepProps) {
  const { t } = useTranslation();
  const name = student.displayName;
  return (
    <SafeAreaView className="flex-1 bg-ground" style={nightSky}>
      <ScrollView contentContainerClassName="grow px-s4 pb-s6 pt-s6">
        <View className="w-full grow gap-s5 tablet:mx-auto tablet:w-[480px]">
          <View className="grow items-center justify-center gap-s5 py-s5">
            <View>
              <StudentAvatar
                avatar={student.avatar}
                iconSize={72}
                className="h-[144px] w-[144px]"
                accessibilityLabel={t('studentForm.avatar.named', {
                  number: avatarNumber(student.avatar),
                  name,
                })}
              />
              {/* Progress mint never stands alone: the badge carries a check (X01-R02). */}
              <View className="absolute bottom-0 right-0 h-[44px] w-[44px] items-center justify-center rounded-full border-4 border-ground bg-progress">
                <SymbolView
                  name={{ ios: 'checkmark', android: 'check', web: 'check' }}
                  size={22}
                  tintColor={colors.ground}
                />
              </View>
            </View>
            <View className="gap-s2">
              <Text
                accessibilityRole="header"
                className="text-center font-display text-title text-text"
              >
                {t('onboarding.done.title', { name })}
              </Text>
              <Text className="font-sans text-center text-body text-text-2">
                {t('onboarding.done.body')}
              </Text>
            </View>
          </View>
          <View className="gap-s3">
            <Button
              label={t('onboarding.done.startHere')}
              accessibilityHint={t('onboarding.done.startHereHint')}
              onPress={onStartStudentMode}
            />
            <Button variant="outline" label={t('onboarding.done.goHome')} onPress={onGoHome} />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
