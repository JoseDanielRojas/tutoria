import { useLocalSearchParams, useRouter } from 'expo-router';

import { NewUpload } from '@/features/materials/NewUpload';

// New upload (M03-R03). A started upload replaces this screen with its progress (M03-R07).
export default function GuardianNewUpload() {
  const router = useRouter();
  const { studentId, subjectHint } = useLocalSearchParams<{
    studentId?: string;
    subjectHint?: string;
  }>();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/guardian/material'));
  return (
    <NewUpload
      initialStudentId={studentId}
      initialSubjectHint={subjectHint}
      onBack={back}
      onStarted={() => router.replace('/guardian/material/uploading')}
      onOpenCamera={(limit) =>
        router.push({ pathname: '/guardian/material/camera', params: { left: String(limit) } })
      }
    />
  );
}
