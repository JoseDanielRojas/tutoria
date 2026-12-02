import { useRouter } from 'expo-router';

import { AuthScreen } from '@/features/auth/AuthScreen';
import { useGuard } from '@/features/guard/RouteGuard';

// M01-R01. After sign-in the root guard picks the screen (M01-R03).
export default function SignIn() {
  const router = useRouter();
  const { refresh } = useGuard();
  return (
    <AuthScreen
      mode="signIn"
      onAuthenticated={refresh}
      onSwitchMode={() => router.replace('/sign-up')}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))}
    />
  );
}
