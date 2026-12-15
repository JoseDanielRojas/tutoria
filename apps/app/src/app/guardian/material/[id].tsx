import { useLocalSearchParams, useRouter } from 'expo-router';

import { MaterialDetail } from '@/features/materials/MaterialReview';

// One material (M03-R09): the review when it is `needs_confirmation`, otherwise its state.
// Retaking a page waits for the replace-page endpoint (M03-R13, task 11).
export default function GuardianMaterialDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/guardian/material'));
  return <MaterialDetail materialId={id} onBack={back} onConfirmed={back} />;
}
