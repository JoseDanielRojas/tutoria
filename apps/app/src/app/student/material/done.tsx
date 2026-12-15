import { useRouter } from 'expo-router';

import { StudentUploadStatus } from '@/features/materials/StudentUploadStatus';

// After a student upload (M03-R16): progress, then "¡Listo! Tu encargado lo va a revisar".
// There is no student route to a material's review (M03-AC07).
export default function StudentUploadDone() {
  const router = useRouter();
  return (
    <StudentUploadStatus
      onUploadAnother={() => router.replace('/student/material/new')}
      onGoHome={() => router.replace('/student')}
      onBlocked={() => router.replace('/student/blocked')}
    />
  );
}
