import { useLocalSearchParams, useRouter } from 'expo-router';

import { CallbackScreen } from '@/features/auth/CallbackScreen';
import { useGuard } from '@/features/guard/RouteGuard';
import { reauthIntentStore } from '@/features/student-mode/reauth-intent';
import { useFinishReauth } from '@/features/student-mode/use-finish-reauth';

// M01-R01: OAuth (web) and magic-link redirects land here with `?code=`. When the sign-in was the
// exit flow's re-auth (M01-R13), its stored mark sends the guardian on to the new PIN.
export default function Callback() {
  const router = useRouter();
  const { refresh } = useGuard();
  const finish = useFinishReauth();
  const { code } = useLocalSearchParams<{ code?: string }>();
  return (
    <CallbackScreen
      code={typeof code === 'string' ? code : undefined}
      onAuthenticated={() => {
        void reauthIntentStore.take().then((pending) => (pending ? finish(pending) : refresh()));
      }}
      onRetry={() => {
        // A failed re-auth link goes back to the exit flow's sign-in, not the normal one.
        void reauthIntentStore
          .peek()
          .then((reason) =>
            reason
              ? router.replace({ pathname: '/student/reauth', params: { reason } })
              : router.replace('/sign-in'),
          );
      }}
    />
  );
}
