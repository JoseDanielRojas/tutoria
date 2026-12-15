import { useLocalSearchParams, useRouter } from 'expo-router';

import { NewUpload } from '@/features/materials/NewUpload';

// New upload (M03-R03). The uploading screen (task 7) comes next: for now a started upload goes
// back to the Material tab, which refreshes when the material exists.
export default function GuardianNewUpload() {
  const router = useRouter();
  const { studentId } = useLocalSearchParams<{ studentId?: string }>();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/guardian/material'));
  return (
    <NewUpload
      initialStudentId={studentId}
      onBack={back}
      onStarted={back}
      onOpenCamera={(limit) =>
        router.push({ pathname: '/guardian/material/camera', params: { left: String(limit) } })
      }
    />
  );
}
