import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { AuthScreen } from '@/features/auth/AuthScreen';
import { isGuardianUnlocked } from '@/features/student-mode/guardian-unlock';
import { reauthIntentStore, toReauthReason } from '@/features/student-mode/reauth-intent';
import { useFinishReauth } from '@/features/student-mode/use-finish-reauth';
import { LevelThemeProvider } from '@/theme/LevelThemeProvider';

// The exit flow's full sign-in (M01-R13): after "Olvidé mi PIN", the 5th wrong guardian PIN, an
// expired session, or `RECENT_AUTH_REQUIRED` on the new PIN. Every sign-in method is offered: a
// magic link or a web OAuth redirect comes back on `/callback`, which reads the stored mark.
export default function GuardianReauth() {
  const { t } = useTranslation();
  const router = useRouter();
  const finish = useFinishReauth();
  const params = useLocalSearchParams<{ reason?: string }>();
  const reason = toReauthReason(params.reason) ?? 'forgot';
  return (
    <LevelThemeProvider level="secondary">
      <AuthScreen
        mode="signIn"
        intro={{
          title: t(`guardianReauth.${reason}.title`),
          body: t(`guardianReauth.${reason}.body`),
        }}
        onAuthenticated={() => {
          void reauthIntentStore.take().then((pending) => finish(pending ?? reason));
        }}
        onBack={() => {
          void reauthIntentStore.clear();
          router.replace(isGuardianUnlocked() ? '/guardian' : '/student/pick-profile');
        }}
      />
    </LevelThemeProvider>
  );
}
