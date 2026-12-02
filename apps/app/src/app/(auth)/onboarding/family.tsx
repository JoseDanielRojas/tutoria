import { useRouter } from 'expo-router';

import { FamilyStep } from '@/features/onboarding/FamilyStep';

// Onboarding step 2 (M01-R02). The guard keeps a guardian without a family here (M01-R03).
export default function OnboardingFamily() {
  const router = useRouter();
  return <FamilyStep onContinue={() => router.push('/onboarding/consents')} />;
}
