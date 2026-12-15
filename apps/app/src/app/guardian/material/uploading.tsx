import { useRouter } from 'expo-router';

import { UploadProgress } from '@/features/materials/UploadProgress';

// Uploading and processing (M03-R07, M03-R08). It replaces the new-upload screen, so going back
// lands on the Material tab; the upload keeps going in the queue.
export default function GuardianUploading() {
  const router = useRouter();
  return (
    <UploadProgress
      onGoToMaterial={() =>
        router.canGoBack() ? router.back() : router.replace('/guardian/material')
      }
      onConsents={() => router.push('/guardian/settings/consents')}
      onReview={(id) => router.replace({ pathname: '/guardian/material/[id]', params: { id } })}
    />
  );
}
