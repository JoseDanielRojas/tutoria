import { useRouter } from 'expo-router';

import { MaterialTab } from '@/features/materials/MaterialTab';

// The rows open the review and processing screens once those exist (M03 tasks 7 and 8).
export default function GuardianMaterial() {
  const router = useRouter();
  return (
    <MaterialTab
      onAddStudent={() => router.push('/guardian/students/new')}
      onUpload={(studentId) =>
        router.push({ pathname: '/guardian/material/new', params: { studentId } })
      }
    />
  );
}
