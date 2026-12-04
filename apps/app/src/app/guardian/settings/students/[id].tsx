import { useLocalSearchParams, useRouter } from 'expo-router';

import { StudentEdit } from '@/features/students/StudentEdit';

// Ajustes > a student: edit and change the student PIN (M01-R15).
export default function GuardianStudentSettings() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <StudentEdit
      studentId={id}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/guardian/settings'))}
    />
  );
}
