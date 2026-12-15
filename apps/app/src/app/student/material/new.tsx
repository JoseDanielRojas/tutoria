import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { NewUpload } from '@/features/materials/NewUpload';
import { useActiveStudent } from '@/features/student-mode/active-student';
import { nightSky } from '@/theme/effects';
import { colors } from '@/theme/tokens';

// Student upload (M03-R16): the same steps with the signed-in student fixed, then the done
// screen. Without a student session, back to the profile picker.
export default function StudentNewUpload() {
  const { t } = useTranslation();
  const router = useRouter();
  const active = useActiveStudent();

  useEffect(() => {
    if (active.status === 'none') router.replace('/student/pick-profile');
  }, [active.status, router]);

  if (active.status !== 'ready') {
    return (
      <View className="flex-1 items-center justify-center bg-ground" style={nightSky}>
        <ActivityIndicator color={colors.text} accessibilityLabel={t('common.loading')} />
      </View>
    );
  }
  return (
    <NewUpload
      student={{ id: active.studentId }}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/student/subjects'))}
      onStarted={() => router.replace('/student/material/done')}
      onOpenCamera={(limit) =>
        router.push({ pathname: '/student/material/camera', params: { left: String(limit) } })
      }
    />
  );
}
