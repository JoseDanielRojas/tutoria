import { useLocalSearchParams, useRouter } from 'expo-router';

import { MaterialDetail } from '@/features/materials/MaterialReview';

// One material (M03-R09, R15): the review when it is `needs_confirmation`, the failed state with
// "Subir de nuevo", otherwise its state. Retaking a page and discarding wait for the replace-page
// and discard endpoints (M03-R13, R14, task 11).
export default function GuardianMaterialDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/guardian/material'));
  return (
    <MaterialDetail
      materialId={id}
      onBack={back}
      onConfirmed={back}
      onUploadAgain={({ studentId, subjectId }) =>
        router.replace({
          pathname: '/guardian/material/new',
          params: { studentId, ...(subjectId ? { subjectHint: subjectId } : {}) },
        })
      }
      onConsents={() => router.push('/guardian/settings/consents')}
    />
  );
}
