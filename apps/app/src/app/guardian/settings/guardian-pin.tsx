import { useRouter } from 'expo-router';

import { GuardianPinReset } from '@/features/student-mode/GuardianPinReset';

// A new guardian PIN after the exit flow's full sign-in (M01-R13). Ajustes adds the change with
// the current PIN here in task 13 (M01-R15).
export default function GuardianPinSettings() {
  const router = useRouter();
  return (
    <GuardianPinReset
      onDone={() => router.replace('/guardian')}
      onReauth={(reason) => router.replace({ pathname: '/student/reauth', params: { reason } })}
    />
  );
}
