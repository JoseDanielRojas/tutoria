import { useRouter } from 'expo-router';

import { useGuard } from '@/features/guard/RouteGuard';
import { chooseStudent } from '@/features/student-mode/chosen-student';
import { StudentPicker } from '@/features/student-mode/StudentPicker';

// Route-guard target for a device in student mode (M01-R11).
export default function PickProfile() {
  const router = useRouter();
  const { deviceRevoked } = useGuard();
  return (
    <StudentPicker
      onChoose={(student) => {
        chooseStudent(student);
        router.push('/student/pin');
      }}
      onDeviceRevoked={() => void deviceRevoked()}
      onGuardianMode={() => router.push('/student/exit')}
    />
  );
}
