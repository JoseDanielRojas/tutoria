import { useRouter } from 'expo-router';

import { MaterialTab } from '@/features/materials/MaterialTab';

// A row opens its material: the review when it is ready to review (M03-R09), else its state.
export default function GuardianMaterial() {
  const router = useRouter();
  return (
    <MaterialTab
      onAddStudent={() => router.push('/guardian/students/new')}
      onUpload={(studentId) =>
        router.push({ pathname: '/guardian/material/new', params: { studentId } })
      }
      onOpen={(material) =>
        router.push({ pathname: '/guardian/material/[id]', params: { id: material.id } })
      }
    />
  );
}
