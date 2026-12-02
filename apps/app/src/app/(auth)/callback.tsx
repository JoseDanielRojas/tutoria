import { useLocalSearchParams, useRouter } from 'expo-router';

import { CallbackScreen } from '@/features/auth/CallbackScreen';

// M01-R01: OAuth (web) and magic-link redirects land here with `?code=`.
export default function Callback() {
  const router = useRouter();
  const { code } = useLocalSearchParams<{ code?: string }>();
  return (
    <CallbackScreen
      code={typeof code === 'string' ? code : undefined}
      onAuthenticated={() => router.replace('/guardian')}
      onRetry={() => router.replace('/sign-in')}
    />
  );
}
