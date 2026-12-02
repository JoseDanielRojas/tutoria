import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import { useGuard } from '@/features/guard/RouteGuard';
import { ConsentsStep } from '@/features/onboarding/ConsentsStep';

// Onboarding step 3 (M01-R04). Once the family exists the guard moves on to the student step.
export default function OnboardingConsents() {
  const router = useRouter();
  const { refresh } = useGuard();
  return (
    <ConsentsStep
      onCreated={refresh}
      onMissingFamily={() => router.replace('/onboarding/family')}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/onboarding/family'))}
      openDocument={(url) => void WebBrowser.openBrowserAsync(url)}
    />
  );
}
