import { useRouter } from 'expo-router';

import { useGuard } from '@/features/guard/RouteGuard';
import { forgetChosenStudent } from '@/features/student-mode/chosen-student';
import { GuardianExit } from '@/features/student-mode/GuardianExit';

// Guardian PIN to leave student mode (M01-R13). Opened from the picker's "Modo encargado" lock.
export default function ExitStudentMode() {
  const router = useRouter();
  const { refresh } = useGuard();
  return (
    <GuardianExit
      onUnlocked={() => {
        forgetChosenStudent();
        void refresh().then(() => router.replace('/guardian'));
      }}
      onReauth={(reason) => router.replace({ pathname: '/student/reauth', params: { reason } })}
      onDeviceRevoked={() => {
        router.replace('/student/unlinked');
        void refresh();
      }}
      onCancel={() =>
        router.canGoBack() ? router.back() : router.replace('/student/pick-profile')
      }
    />
  );
}
