import { useLocalSearchParams, useRouter } from 'expo-router';

import { GuardianPinChange } from '@/features/settings/GuardianPinChange';
import { GuardianPinReset } from '@/features/student-mode/GuardianPinReset';
import { reauthIntentStore } from '@/features/student-mode/reauth-intent';

// The guardian PIN. From Ajustes: changed with the current PIN (M01-R15). With `?mode=reset`,
// after the exit flow's full sign-in: a new PIN without the old one (M01-R13). The API is the gate
// for the reset (`RECENT_AUTH_REQUIRED` more than 5 minutes after the sign-in).
export default function GuardianPinSettings() {
  const router = useRouter();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  if (mode === 'reset') {
    return (
      <GuardianPinReset
        onDone={() => router.replace('/guardian')}
        onReauth={(reason) => router.replace({ pathname: '/student/reauth', params: { reason } })}
      />
    );
  }
  return (
    <GuardianPinChange
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/guardian/settings'))}
      onForgot={() => {
        // Kept so a magic link or a web OAuth redirect still opens the new-PIN screen.
        void reauthIntentStore
          .mark('forgot')
          .catch(() => undefined)
          .then(() =>
            router.navigate({ pathname: '/student/reauth', params: { reason: 'forgot' } }),
          );
      }}
    />
  );
}
