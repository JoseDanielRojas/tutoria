import { useRouter } from 'expo-router';

import { AuthScreen } from '@/features/auth/AuthScreen';

// M01-R01. Task 3 replaces the `/guardian` target with the onboarding-aware route guard.
export default function SignIn() {
  const router = useRouter();
  return (
    <AuthScreen
      mode="signIn"
      onAuthenticated={() => router.replace('/guardian')}
      onSwitchMode={() => router.replace('/sign-up')}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))}
    />
  );
}
